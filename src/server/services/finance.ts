import "server-only";
import { fmt } from "@/i18n/format";
import { errorsT } from "@/i18n/server";
import { formatBaht } from "@/core/rules/money";
import { json, q, q1, run, tx } from "@/server/db";
import { audit } from "./audit";
import { bankMove, payoutAccounts } from "./banks";
import { move } from "./wallet";
import { awardPoints } from "./points";
import { canPayByHand, canRefund, leftToPay } from "@/domain/withdrawals";
import { isComeback } from "@/domain/comeback";
import { queuePush } from "./push";

export interface ReceivingAccount {
  bank: string;
  account: string;
  name: string;
}

export interface DepositRow {
  id: number;
  user_id: number;
  amount: number;
  /** the website account the member was told to transfer to (bank_accounts.id) */
  bank_account_id: number | null;
  bonus: number;
  promotion_id: number | null;
  status: "awaiting" | "pending" | "approved" | "rejected" | "expired";
  to_bank: string | null;
  slip: string | null;
  note: string | null;
  created_at: number;
  expires_at: number;
  confirmed_at: number | null;
  reviewed_at: number | null;
  reviewed_by: number | null;
  /** migration 17: "gateway" deposits are paid through a payment gateway and credited by the scheduler */
  method?: "bank" | "gateway";
  gateway_id?: number | null;
  gateway_ref?: string | null;
  gateway_txn_id?: string | null;
  /** the gateway's own status word (success, refunded, …) */
  gateway_status?: string | null;
  pay_url?: string | null;
  gateway_checked_at?: number | null;
}

export interface Deposit {
  id: number;
  amount: number;
  bonus: number;
  promotionId: number | null;
  status: DepositRow["status"];
  toBank: ReceivingAccount | null;
  createdAt: number;
  expiresAt: number;
  hasSlip: boolean;
  note: string | null;
}

export const toDeposit = (r: DepositRow): Deposit => ({
  id: r.id,
  amount: r.amount,
  bonus: r.bonus,
  promotionId: r.promotion_id,
  status: r.status,
  toBank: json.parse<ReceivingAccount | null>(r.to_bank, null),
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  hasSlip: !!r.slip,
  note: r.note,
});

type Fail = { ok: false; error: string };

interface PromotionRow {
  id: number;
  title: string;
  bonus_percent: number;
  max_bonus: number;
  min_deposit: number;
  turnover_x: number;
  once_per_user: number;
  active: number;
  /** migration 23: only for members who haven't deposited in this many days (0: everyone) */
  away_days?: number;
}

/** When the member's last credited deposit was, other than `exceptId` (null: never). */
export async function lastDepositAt(userId: number, exceptId = 0): Promise<number | null> {
  const r = await q1<{ at: number | null }>(
    "SELECT MAX(COALESCE(reviewed_at, created_at)) AS at FROM deposits WHERE user_id = ? AND status = 'approved' AND id <> ?",
    userId,
    exceptId,
  );
  return r?.at === null || r?.at === undefined ? null : Number(r.at);
}

/**
 * Why the promotion can't go with this deposit, or null. `deposit`: the deposit being credited, judged as of
 * when the member made it (a member who was away then still is, however long staff take to check it).
 */
async function promotionProblem(userId: number, promotionId: number, amount: number, deposit?: { id: number; createdAt: number }): Promise<string | null> {
  const e = await errorsT();
  const p = await q1<PromotionRow>("SELECT * FROM promotions WHERE id = ?", promotionId);
  if (!p || !p.active) return e.wallet.promoClosed;
  if (p.bonus_percent <= 0) return e.wallet.promoNoBonus;
  if (amount < p.min_deposit) return fmt(e.wallet.promoMin, { amount: formatBaht(p.min_deposit, { decimals: "auto" }) });
  if (p.once_per_user && (await q1("SELECT 1 FROM promotion_claims WHERE user_id = ? AND promotion_id = ?", userId, promotionId))) {
    return e.wallet.promoUsed;
  }
  const away = Number(p.away_days ?? 0);
  if (away > 0 && !isComeback(await lastDepositAt(userId, deposit?.id), deposit?.createdAt ?? Date.now(), away)) return fmt(e.wallet.promoAway, { days: away });
  return null;
}

/**
 * Credit a deposit. `gateway`: the payment gateway confirmed the payment (scheduler, no staff member),
 * which may come after the deposit expired: a payin verified late is still money received.
 */
export async function approveDeposit(
  depositId: number,
  actorId: number | null,
  now = Date.now(),
  ip: string | null = null,
  opts: { gateway?: boolean; bank?: "late" | "staff" } = {},
): Promise<{ ok: true } | Fail> {
  const e = await errorsT();
  return tx(async () => {
    const d = await q1<DepositRow>("SELECT * FROM deposits WHERE id = ? FOR UPDATE", depositId);
    if (!d) return { ok: false as const, error: e.wallet.depositNotFound };
    // Closed deposits are credited only on proof of payment: the gateway's word, or a bank notice that
    // came late (bank-notices.ts) or that staff matched to it by hand.
    const late =
      (opts.gateway === true && d.status === "expired" && d.method === "gateway") ||
      (opts.bank === "late" && d.status === "expired" && d.method === "bank") ||
      (opts.bank === "staff" && (d.status === "expired" || d.status === "rejected") && d.method === "bank");
    if (d.status !== "pending" && d.status !== "awaiting" && !late) return { ok: false as const, error: e.wallet.alreadyProcessed };
    const ref = `DP${String(d.id).padStart(6, "0")}`;
    await q1("SELECT id FROM users WHERE id = ? FOR UPDATE", d.user_id);
    await move(d.user_id, "balance", d.amount, "deposit", { ref, note: "ฝากเงิน", now, actorId });
    // Loyalty points for the deposit itself (never for the promotion bonus below).
    await awardPoints(d.user_id, d.amount, "deposit", { ref, actorId, now });
    // The money arrived in the website account the member was given: its recorded balance follows.
    if (d.bank_account_id) await bankMove(Number(d.bank_account_id), d.amount, "deposit", ref, null, actorId, now);

    let bonus = 0;
    if (d.promotion_id !== null && !(await promotionProblem(d.user_id, d.promotion_id, d.amount, { id: d.id, createdAt: d.created_at }))) {
      const p = (await q1<PromotionRow>("SELECT * FROM promotions WHERE id = ?", d.promotion_id))!;
      bonus = Math.floor((d.amount * p.bonus_percent) / 100);
      if (p.max_bonus > 0) bonus = Math.min(bonus, p.max_bonus);
      if (bonus > 0) {
        await move(d.user_id, "balance", bonus, "bonus", { ref, note: p.title, now, actorId });
        await run("UPDATE users SET turnover_required = turnover_required + ? WHERE id = ?", (d.amount + bonus) * p.turnover_x, d.user_id);
        await run(
          "INSERT INTO promotion_claims (promotion_id, user_id, deposit_id, bonus, created_at) VALUES (?, ?, ?, ?, ?)",
          p.id,
          d.user_id,
          d.id,
          bonus,
          now,
        );
      }
    }
    await run("UPDATE users SET first_deposit_at = ? WHERE id = ? AND first_deposit_at IS NULL", now, d.user_id);
    await run("UPDATE deposits SET status = 'approved', bonus = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?", bonus, now, actorId, depositId);
    await queuePush(d.user_id, "deposit_ok", { amount: d.amount, bonus }, `deposit_ok:${depositId}`, now);
    if (actorId !== null) await audit(actorId, "deposit.approve", `deposit:${depositId}`, { amount: d.amount, bonus, bankAccount: d.bank_account_id }, now, ip);
    return { ok: true as const };
  });
}

export async function rejectDeposit(
  depositId: number,
  actorId: number,
  note: string,
  now = Date.now(),
  ip: string | null = null,
): Promise<{ ok: true } | Fail> {
  const e = await errorsT();
  return tx(async () => {
    const changed = (
      await run(
        "UPDATE deposits SET status = 'rejected', note = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ? AND status IN ('awaiting','pending')",
        note.slice(0, 255) || null,
        now,
        actorId,
        depositId,
      )
    ).changes;
    if (!changed) return { ok: false as const, error: e.wallet.alreadyProcessed };
    const d = await q1<{ user_id: number; amount: number }>("SELECT user_id, amount FROM deposits WHERE id = ?", depositId);
    if (d) await queuePush(Number(d.user_id), "deposit_no", { amount: Number(d.amount) }, `deposit_no:${depositId}`, now);
    await audit(actorId, "deposit.reject", `deposit:${depositId}`, { note }, now, ip);
    return { ok: true as const };
  });
}

/** Bank-transfer deposits nobody confirmed in time. Gateway deposits close on the gateway's word (payments.ts). */
export async function expireDeposits(now = Date.now()) {
  return (await run("UPDATE deposits SET status = 'expired' WHERE status = 'awaiting' AND expires_at < ? AND method = 'bank'", now)).changes;
}

export interface WithdrawalRow {
  id: number;
  user_id: number;
  amount: number;
  /** the website account staff paid it from (bank_accounts.id) */
  paid_from_id: number | null;
  bank_code: string;
  bank_account: string;
  bank_name: string;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: number | null;
  /** migration 18: how it was paid, and the trail (see services/payouts.ts) */
  payout_method?: "manual" | "gateway" | null;
  payout_gateway_id?: number | null;
  payout_ref?: string | null;
  payout_txn_id?: string | null;
  payout_status?: string | null;
  payout_by?: number | null;
  payout_at?: number | null;
  payout_paid?: number | null;
  payout_fee?: number | null;
  /** staff's transfer slip (image reference) and the bank's reference number, for payments by hand */
  slip?: string | null;
  transfer_ref?: string | null;
  reviewed_ip?: string | null;
}

/**
 * Mark a withdrawal as paid. When the website has withdraw accounts, staff must say which one the
 * money left from, and its recorded balance goes down by the amount.
 */
export async function approveWithdrawal(
  id: number,
  actorId: number,
  now = Date.now(),
  ip: string | null = null,
  paidFromId: number | null = null,
  proof: { slip: string | null; transferRef: string } = { slip: null, transferRef: "" },
): Promise<{ ok: true } | Fail> {
  const e = await errorsT();
  const accounts = await payoutAccounts();
  if (accounts.length > 0 && paidFromId === null) return { ok: false, error: e.admin.payFromRequired };
  if (paidFromId !== null && !accounts.some((a) => a.id === paidFromId)) return { ok: false, error: e.admin.payFromInvalid };
  // Paying by hand leaves a trail staff cannot edit later: the bank's slip and its reference number.
  const transferRef = proof.transferRef.trim().replace(/\s+/g, " ");
  if (!proof.slip) return { ok: false, error: e.admin.withdrawSlipRequired };
  if (transferRef.length < 4 || transferRef.length > 64) return { ok: false, error: e.admin.withdrawRefRequired };
  return tx(async () => {
    const w = await q1<WithdrawalRow>("SELECT * FROM withdrawals WHERE id = ? FOR UPDATE", id);
    if (!w || w.status !== "pending") return { ok: false as const, error: e.wallet.alreadyProcessed };
    // While a gateway payout is out, the money may still move: paying by hand now could pay twice.
    if (!canPayByHand({ status: w.status, payout_status: w.payout_status ?? null, payout_at: w.payout_at ?? null }, now)) return { ok: false as const, error: e.admin.payoutInFlight };
    const owed = leftToPay({ amount: w.amount, payout_status: w.payout_status ?? null, payout_paid: w.payout_paid ?? null });
    await run(
      `UPDATE withdrawals SET status = 'approved', reviewed_at = ?, reviewed_by = ?, paid_from_id = ?, payout_method = 'manual',
         slip = ?, transfer_ref = ?, reviewed_ip = ? WHERE id = ?`,
      now,
      actorId,
      paidFromId,
      proof.slip,
      transferRef,
      ip?.slice(0, 45) ?? null,
      id,
    );
    if (paidFromId !== null) await bankMove(paidFromId, -owed, "withdrawal", `WD${String(id).padStart(6, "0")}`, null, actorId, now);
    await queuePush(Number(w.user_id), "withdraw_ok", { amount: Number(w.amount) }, `withdraw_ok:${id}`, now);
    await audit(actorId, "withdraw.approve", `withdrawal:${id}`, { amount: w.amount, paidByHand: owed, paidFrom: paidFromId, transferRef, slip: proof.slip }, now, ip);
    return { ok: true as const };
  });
}

export async function rejectWithdrawal(id: number, actorId: number, note: string, now = Date.now(), ip: string | null = null): Promise<{ ok: true } | Fail> {
  const e = await errorsT();
  return tx(async () => {
    const w = await q1<WithdrawalRow>("SELECT * FROM withdrawals WHERE id = ? FOR UPDATE", id);
    if (!w || w.status !== "pending") return { ok: false as const, error: e.wallet.alreadyProcessed };
    // A payout still out, or part already delivered: refunding would pay the member twice.
    if (!canRefund({ status: w.status, payout_status: w.payout_status ?? null, payout_at: w.payout_at ?? null }, now)) {
      return { ok: false as const, error: w.payout_status === "partial_success" ? e.admin.payoutPartial : e.admin.payoutInFlight };
    }
    await run(
      "UPDATE withdrawals SET status = 'rejected', note = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      note.slice(0, 255) || null,
      now,
      actorId,
      id,
    );
    await move(w.user_id, "balance", w.amount, "withdraw_refund", {
      ref: `WD${String(id).padStart(6, "0")}`,
      note: note ? `คืนเงินถอน: ${note}` : "คืนเงินถอน",
      now,
      actorId,
    });
    await queuePush(Number(w.user_id), "withdraw_no", { amount: Number(w.amount) }, `withdraw_no:${id}`, now);
    await audit(actorId, "withdraw.reject", `withdrawal:${id}`, { note }, now, ip);
    return { ok: true as const };
  });
}

/** Requests waiting for staff, and the money the waiting deposits will move into members' games (satang). One query. */
export async function pendingCounts() {
  const r = await q1<{ d: number; ds: number | null; w: number }>(
    `SELECT (SELECT COUNT(*) FROM deposits WHERE status = 'pending') AS d, (SELECT SUM(amount) FROM deposits WHERE status = 'pending') AS ds,
            (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') AS w`,
  );
  return { deposits: Number(r?.d ?? 0), depositSum: Number(r?.ds ?? 0), withdrawals: Number(r?.w ?? 0) };
}

export async function depositsForUser(userId: number, limit = 20) {
  return (await q<DepositRow>("SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT ?", userId, limit)).map(toDeposit);
}
