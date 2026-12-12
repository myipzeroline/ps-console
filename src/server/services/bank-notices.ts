import "server-only";
import {
  MATCH,
  accountMatches,
  decideMatch,
  isNoticeSource,
  noticeFingerprint,
  parseNotice,
  senderMatches,
  type DepositCandidate,
  type NoticeSource,
  type ReviewReason,
} from "@/domain/bank-notices";
import { creditedText, linkedText, reviewText, staffText } from "@/domain/telegram";
import { q, q1, run, tx } from "@/server/db";
import { pussy888Ready } from "@/server/pussy888";
import { audit } from "./audit";
import { approveDeposit } from "./finance";
import { pushToGame } from "./game-wallet";
import { queueTelegram } from "./telegram";

/**
 * Deposits paid by bank transfer, matched from the banks' LINE notifications (SCB, KBank). The LINE
 * connection saves every message from the bank accounts bound here (line/records.ts); this reads each of
 * those messages once into bank_notices and matches the money coming in to the deposit that asked for that
 * exact amount (domain/bank-notices.ts). Duplicates are refused at every step:
 *   - a LINE message is read once (bank_notices.line_message_id is unique),
 *   - one bank transaction is one notice, whichever message carried it (fingerprint unique),
 *   - a deposit holds its amount on its account until a while after it closes (deposits.match_slot), so
 *     no two deposits there ask for the same amount meanwhile,
 *   - crediting and linking happen in one transaction that locks the notice and the deposits, and the
 *     links are unique both ways (a notice pays one deposit, a deposit is paid by one notice).
 * Anything not certain waits for staff (the bank notices page) with its reason, and is sent to Telegram.
 */

type Actor = { id: number; ip: string | null };

/** Amounts stay held this long after their deposit closed (late notices still find it; nobody else is asked for it). */
export const HOLD_MS = MATCH.lateMs;
/** How far back unread messages are looked for (a LINE connection that was down catches up). */
const READ_BACK_MS = 2 * 24 * 3_600_000;

type Notifier = {
  id: number;
  bank_code: string;
  account_no: string;
  account_name: string;
  notify_source: string;
  notify_mid: string;
  notify_since: number | null;
};

const notifiers = () =>
  q<Notifier>(
    "SELECT id, bank_code, account_no, account_name, notify_source, notify_mid, notify_since FROM bank_accounts WHERE notify_source IS NOT NULL AND notify_mid IS NOT NULL AND archived_at IS NULL",
  );

const accountOf = (a: { bank_code: string; account_name: string } | undefined, hint: string | null) => ({
  bank: a?.bank_code ?? "",
  hint: hint ?? "",
  name: a?.account_name ?? "",
});

type NoticeInsert = {
  messageId: string;
  mid: string;
  source: string;
  kind: string;
  status: "new" | "review" | "ignored";
  reason: string | null;
  accountId: number | null;
  hint: string | null;
  amount: number | null;
  balance: number | null;
  bankAt: number | null;
  receivedAt: number;
  from: { name: string; account: string; bank: string } | null;
  text: string | null;
  fingerprint: string | null;
};

async function insertNotice(n: NoticeInsert, now: number): Promise<number> {
  return (
    await run(
      `INSERT INTO bank_notices (line_message_id, sender_mid, source, kind, bank_account_id, account_hint, amount, balance, bank_at, received_at,
         from_name, from_account, from_bank, text, fingerprint, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      n.messageId,
      n.mid,
      n.source,
      n.kind,
      n.accountId,
      n.hint,
      n.amount,
      n.balance,
      n.bankAt,
      n.receivedAt,
      n.from?.name.slice(0, 120) ?? null,
      n.from?.account.slice(0, 30) ?? null,
      n.from?.bank.slice(0, 60) ?? null,
      n.text?.slice(0, 4000) ?? null,
      n.fingerprint,
      n.status,
      n.reason,
      now,
    )
  ).lastId;
}

const isDuplicate = (error: unknown, key: string) => (error as { errno?: number }).errno === 1062 && String((error as Error).message).includes(key);

/**
 * Read the bank accounts' new LINE messages into notices (each once). `freshOnly`: just the last minutes
 * (the quick watch); otherwise the last two days (catching up after the LINE connection was down).
 */
export async function readBankMessages(now = Date.now(), freshOnly = false): Promise<number> {
  const accounts = await notifiers();
  if (accounts.length === 0) return 0;
  const mids = [...new Set(accounts.map((a) => a.notify_mid))];
  const messages = await q<{ message_id: string; mid: string; type: string; text: string | null; sent_at: number }>(
    `SELECT m.message_id, m.mid, m.type, m.text, m.sent_at FROM line_messages m
     WHERE m.mid IN (?) AND m.sent_at >= ? AND NOT EXISTS (SELECT 1 FROM bank_notices n WHERE n.line_message_id = m.message_id)
     ORDER BY m.sent_at, m.message_id LIMIT 100`,
    mids,
    now - (freshOnly ? 10 * 60_000 : READ_BACK_MS),
  );
  for (const m of messages) {
    const sentAt = Number(m.sent_at);
    const mine = accounts.filter((a) => a.notify_mid === m.mid && sentAt >= Number(a.notify_since ?? 0) && isNoticeSource(a.notify_source));
    const base = {
      messageId: m.message_id,
      mid: m.mid,
      receivedAt: sentAt,
      text: m.text,
      accountId: null,
      hint: null,
      amount: null,
      balance: null,
      bankAt: null,
      from: null,
      fingerprint: null,
    };
    await tx(async () => {
      if (mine.length === 0) {
        // Sent before the account was bound to this LINE account: never read as money.
        await insertNotice({ ...base, source: "-", kind: "old", status: "ignored", reason: null }, now);
        return;
      }
      const source = mine[0].notify_source as NoticeSource;
      const parsed = m.type === "UNREADABLE" ? ({ kind: "unreadable" } as const) : parseNotice(source, m.text ?? "");
      if (parsed.kind === "outgoing" || parsed.kind === "other") {
        await insertNotice({ ...base, source, kind: parsed.kind, status: "ignored", reason: null }, now);
        return;
      }
      if (parsed.kind === "unreadable") {
        const id = await insertNotice({ ...base, source, kind: "unreadable", status: "review", reason: "unreadable" }, now);
        await queueTelegram(
          "alerts",
          `review:${id}`,
          reviewText({ reason: "unreadable", amount: null, account: null, bankAt: null, from: null, suggested: null }) +
            `\n<pre>${escapeText(m.text ?? "")}</pre>`,
          now,
        );
        return;
      }
      const fits = mine.filter((a) => a.notify_source === source && accountMatches(a.account_no, parsed.accountHint));
      const account = fits.length === 1 ? fits[0] : null;
      const reason: ReviewReason | null = account ? null : fits.length === 0 ? "unknown_account" : "ambiguous_account";
      const row: NoticeInsert = {
        ...base,
        source,
        kind: "incoming",
        status: account ? "new" : "review",
        reason,
        accountId: account?.id ?? null,
        hint: parsed.accountHint,
        amount: parsed.amount,
        balance: parsed.balance,
        bankAt: parsed.at,
        from: parsed.from,
        fingerprint: noticeFingerprint(source, parsed),
      };
      let id: number;
      try {
        id = await insertNotice(row, now);
      } catch (error) {
        // The same bank transaction came in another message: kept, but never counted again.
        if (!isDuplicate(error, "bank_notices_fingerprint")) throw error;
        await insertNotice({ ...row, fingerprint: null, status: "ignored", reason: "duplicate" }, now);
        return;
      }
      if (reason) {
        await queueTelegram(
          "alerts",
          `review:${id}`,
          reviewText({
            reason,
            amount: parsed.amount,
            account: { bank: source, hint: parsed.accountHint, name: "" },
            bankAt: parsed.at,
            from: parsed.from,
            suggested: null,
          }),
          now,
        );
      }
    });
  }
  return messages.length;
}

const escapeText = (s: string) => s.slice(0, 600).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type NoticeRow = {
  id: number;
  status: string;
  bank_account_id: number | null;
  account_hint: string | null;
  amount: number | null;
  bank_at: number | null;
  received_at: number;
  from_name: string | null;
  from_account: string | null;
  from_bank: string | null;
};

type DepositRow = {
  id: number;
  user_id: number;
  amount: number;
  status: string;
  created_at: number;
  expires_at: number;
  match_slot: number | null;
  notice_id: number | null;
};

const candidateOf = (d: DepositRow): DepositCandidate => ({
  id: Number(d.id),
  amount: Number(d.amount),
  status: d.status,
  createdAt: Number(d.created_at),
  expiresAt: Number(d.expires_at),
  slot: Number(d.match_slot) === 1,
  noticeId: d.notice_id === null ? null : Number(d.notice_id),
});

const memberOf = (userId: number) =>
  q1<{ phone: string | null; name: string | null; bank_code: string | null; bank_account: string | null }>(
    "SELECT phone, name, bank_code, bank_account FROM users WHERE id = ?",
    userId,
  );

/** Match the notices waiting to be matched (oldest first). Returns how many were credited. */
export async function matchBankNotices(now = Date.now()): Promise<number> {
  const waiting = await q<{ id: number }>("SELECT id FROM bank_notices WHERE status = 'new' ORDER BY id LIMIT 50");
  let credited = 0;
  for (const { id } of waiting) {
    const r = await matchOne(Number(id), now).catch((error: unknown) => {
      console.error(`[bank-notices] notice ${id}:`, error instanceof Error ? error.message : error);
      return null;
    });
    if (r?.credited) {
      credited++;
      // Straight on into the pussy888 game, like a gateway deposit; anything left the sweep retries.
      if (pussy888Ready()) {
        await pushToGame(r.userId, { reason: "deposit", ref: `DP${String(r.depositId).padStart(6, "0")}`, now }).catch((error) =>
          console.error(`[bank-notices] deposit ${r.depositId}: push into the game failed`, error instanceof Error ? error.message : error),
        );
      }
    }
  }
  return credited;
}

async function matchOne(noticeId: number, now: number): Promise<{ credited: boolean; depositId: number; userId: number } | null> {
  return tx(async () => {
    const n = await q1<NoticeRow>("SELECT * FROM bank_notices WHERE id = ? FOR UPDATE", noticeId);
    if (!n || n.status !== "new" || n.bank_account_id === null || n.amount === null) return null;
    const amount = Number(n.amount);
    const receivedAt = Number(n.received_at);
    const account = await q1<{ bank_code: string; account_name: string }>("SELECT bank_code, account_name FROM bank_accounts WHERE id = ?", n.bank_account_id);
    // Every deposit of this account near the amount and time, locked until this notice is settled.
    const rows = await q<DepositRow>(
      `SELECT id, user_id, amount, status, created_at, expires_at, match_slot, notice_id FROM deposits
       WHERE bank_account_id = ? AND method = 'bank' AND amount BETWEEN ? AND ? AND created_at BETWEEN ? AND ?
       ORDER BY id FOR UPDATE`,
      n.bank_account_id,
      amount - MATCH.nearSatang,
      amount + MATCH.nearSatang,
      receivedAt - MATCH.suggestMs - 24 * 3_600_000,
      receivedAt + 3_600_000,
    );
    let decision = decideMatch({ amount, at: receivedAt }, rows.map(candidateOf));
    const deposit = decision.depositId !== null ? rows.find((d) => Number(d.id) === decision.depositId) : undefined;
    const member = deposit ? await memberOf(Number(deposit.user_id)) : undefined;
    const from = n.from_name !== null || n.from_account !== null ? { name: n.from_name ?? "", account: n.from_account ?? "", bank: n.from_bank ?? "" } : null;

    if (decision.action === "credit" && member && senderMatches(from, { bankCode: member.bank_code, bankAccount: member.bank_account }) === false) {
      decision = { action: "review", reason: "sender_mismatch", depositId: decision.depositId };
    }

    if (decision.action === "credit" && deposit) {
      const approved = await approveDeposit(Number(deposit.id), null, now, null, decision.late ? { bank: "late" } : {});
      if (!approved.ok) throw new Error(`deposit ${deposit.id} could not be credited: ${approved.error}`);
      await settle(n.id, Number(deposit.id), decision.late ? "late" : "auto", now);
      const bonus = await q1<{ bonus: number }>("SELECT bonus FROM deposits WHERE id = ?", deposit.id);
      await queueTelegram(
        "matched",
        `credit:${n.id}`,
        creditedText({
          depositId: Number(deposit.id),
          amount,
          bonus: Number(bonus?.bonus ?? 0),
          phone: member?.phone ?? null,
          member: member?.name ?? "",
          account: accountOf(account, n.account_hint),
          bankAt: n.bank_at === null ? null : Number(n.bank_at),
          creditedAt: now,
          late: decision.late,
        }),
        now,
      );
      return { credited: true, depositId: Number(deposit.id), userId: Number(deposit.user_id) };
    }

    if (decision.action === "link" && deposit) {
      // Staff credited it from the slip before the notice came: linked, nothing credited again.
      await settle(n.id, Number(deposit.id), "slip", now);
      await queueTelegram("matched", `link:${n.id}`, linkedText({ depositId: Number(deposit.id), amount, account: accountOf(account, n.account_hint) }), now);
      return { credited: false, depositId: Number(deposit.id), userId: Number(deposit.user_id) };
    }

    const reason = decision.action === "review" ? decision.reason : "ambiguous";
    await run(
      "UPDATE bank_notices SET status = 'review', reason = ?, suggested_deposit_id = ? WHERE id = ? AND status = 'new'",
      reason,
      decision.depositId,
      n.id,
    );
    await queueTelegram(
      "alerts",
      `review:${n.id}`,
      reviewText({
        reason,
        amount,
        account: accountOf(account, n.account_hint),
        bankAt: n.bank_at === null ? null : Number(n.bank_at),
        from,
        suggested: deposit ? { depositId: Number(deposit.id), amount: Number(deposit.amount), phone: member?.phone ?? null } : null,
      }),
      now,
    );
    return null;
  });
}

/** Link a notice and a deposit both ways; each side must still be free (unique keys back this up). */
async function settle(noticeId: number, depositId: number, by: "auto" | "late" | "slip" | "staff", now: number, staff?: { id: number; note: string }) {
  const d = await run("UPDATE deposits SET notice_id = ? WHERE id = ? AND notice_id IS NULL", noticeId, depositId);
  if (d.changes !== 1) throw new Error(`deposit ${depositId} already has a bank notice`);
  const n = await run(
    "UPDATE bank_notices SET status = 'matched', deposit_id = ?, matched_by = ?, handled_at = ?, handled_by = ?, handled_note = ? WHERE id = ? AND deposit_id IS NULL",
    depositId,
    by,
    now,
    staff?.id ?? null,
    staff?.note.slice(0, 255) ?? null,
    noticeId,
  );
  if (n.changes !== 1) throw new Error(`notice ${noticeId} is already linked`);
}

/** Deposits closed a while ago give their amount back to their account. */
export async function releaseHeldAmounts(now = Date.now()): Promise<number> {
  return (
    await run(
      "UPDATE deposits SET match_slot = NULL WHERE match_slot = 1 AND status NOT IN ('awaiting','pending') AND GREATEST(expires_at, COALESCE(reviewed_at, 0)) < ?",
      now - HOLD_MS,
    )
  ).changes;
}

export type NoticeError = "notFound" | "handled" | "depositNotFound" | "wrongAccount" | "depositLinked" | "notIncoming" | "reason";

/**
 * Staff match a notice waiting for review to a deposit of the same account. A deposit not credited yet is
 * credited with the amount that really came in; one staff already credited (from the slip) is only linked.
 */
export async function linkNotice(
  noticeId: number,
  depositId: number,
  reason: string,
  actor: Actor & { name: string },
  now = Date.now(),
): Promise<{ ok: true } | { ok: false; error: NoticeError | string }> {
  const why = String(reason ?? "").trim();
  if (why.length < 3) return { ok: false, error: "reason" };
  const result = await tx(async () => {
    const n = await q1<NoticeRow & { kind: string }>("SELECT * FROM bank_notices WHERE id = ? FOR UPDATE", noticeId);
    if (!n) return { ok: false as const, error: "notFound" as const };
    if (n.status !== "review") return { ok: false as const, error: "handled" as const };
    if (n.kind !== "incoming" || n.amount === null || n.bank_account_id === null) return { ok: false as const, error: "notIncoming" as const };
    const d = await q1<DepositRow & { bank_account_id: number | null; method: string }>(
      "SELECT id, user_id, amount, status, created_at, expires_at, match_slot, notice_id, bank_account_id, method FROM deposits WHERE id = ? FOR UPDATE",
      depositId,
    );
    if (!d || d.method !== "bank") return { ok: false as const, error: "depositNotFound" as const };
    if (Number(d.bank_account_id) !== Number(n.bank_account_id)) return { ok: false as const, error: "wrongAccount" as const };
    if (d.notice_id !== null) return { ok: false as const, error: "depositLinked" as const };
    const amount = Number(n.amount);
    const credit = d.status !== "approved";
    if (credit) {
      // The member is credited what really came in.
      // (It gives up its held amount first: the amount it now carries may be held by another deposit.)
      if (Number(d.amount) !== amount) await run("UPDATE deposits SET amount = ?, match_slot = NULL WHERE id = ?", amount, d.id);
      const approved = await approveDeposit(Number(d.id), actor.id, now, actor.ip, { bank: "staff" });
      if (!approved.ok) return { ok: false as const, error: approved.error };
    }
    await settle(n.id, Number(d.id), "staff", now, { id: actor.id, note: why });
    await audit(
      actor.id,
      "banknotice.link",
      `notice:${n.id}`,
      { deposit: Number(d.id), amount, asked: Number(d.amount), credited: credit, reason: why },
      now,
      actor.ip,
    );
    await queueTelegram("matched", `staff-link:${n.id}`, staffText({ action: "link", staff: actor.name, amount, depositId: Number(d.id), reason: why }), now);
    return { ok: true as const, credit, userId: Number(d.user_id), depositId: Number(d.id) };
  });
  if (result.ok && result.credit && pussy888Ready()) {
    await pushToGame(result.userId, { reason: "deposit", ref: `DP${String(result.depositId).padStart(6, "0")}`, now }).catch(() => undefined);
  }
  return result.ok ? { ok: true } : result;
}

/** Staff close a notice without a deposit (money returned, not a member's deposit, a test), with their reason. */
export async function dismissNotice(
  noticeId: number,
  reason: string,
  actor: Actor & { name: string },
  now = Date.now(),
): Promise<{ ok: true } | { ok: false; error: NoticeError }> {
  const why = String(reason ?? "").trim();
  if (why.length < 3) return { ok: false, error: "reason" };
  return tx(async () => {
    const n = await q1<{ id: number; status: string; amount: number | null }>("SELECT id, status, amount FROM bank_notices WHERE id = ? FOR UPDATE", noticeId);
    if (!n) return { ok: false as const, error: "notFound" as const };
    if (n.status !== "review") return { ok: false as const, error: "handled" as const };
    await run(
      "UPDATE bank_notices SET status = 'ignored', handled_by = ?, handled_at = ?, handled_note = ? WHERE id = ?",
      actor.id,
      now,
      why.slice(0, 255),
      n.id,
    );
    await audit(actor.id, "banknotice.dismiss", `notice:${n.id}`, { amount: n.amount === null ? null : Number(n.amount), reason: why }, now, actor.ip);
    await queueTelegram(
      "alerts",
      `staff-dismiss:${n.id}`,
      staffText({ action: "dismiss", staff: actor.name, amount: n.amount === null ? null : Number(n.amount), depositId: null, reason: why }),
      now,
    );
    return { ok: true as const };
  });
}
