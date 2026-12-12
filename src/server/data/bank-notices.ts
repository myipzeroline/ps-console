import "server-only";
import { io } from "next/cache";
import { maskPhone } from "@/domain/banks";
import { WORKER_STALE_MS } from "@/domain/line";
import { q, tolerateMissingColumn, tolerateMissingTable } from "@/server/db";
import { getConnection } from "@/server/line/store";
import { can } from "@/server/services/employee-auth";
import { telegramView } from "@/server/services/telegram";
import { requireEmployee } from "@/server/session";

export type NoticeView = "review" | "matched" | "all";
const PAGE = 50;

type Row = {
  id: number;
  source: string;
  kind: string;
  bank_account_id: number | null;
  account_hint: string | null;
  amount: number | null;
  balance: number | null;
  bank_at: number | null;
  received_at: number;
  from_name: string | null;
  from_account: string | null;
  from_bank: string | null;
  text: string | null;
  status: string;
  reason: string | null;
  deposit_id: number | null;
  suggested_deposit_id: number | null;
  matched_by: string | null;
  handled_note: string | null;
  handled_at: number | null;
  handler: string | null;
  bank_code: string | null;
  account_name: string | null;
};

type Candidate = { id: number; user_id: number; amount: number; status: string; created_at: number; phone: string | null; notice_id: number | null };

/** The bank notices page: notices by tab, and for each one waiting for review the deposits it could belong to. */
export async function getBankNoticesPage(view: NoticeView, page: number) {
  const viewer = await requireEmployee("finance.view");
  await io();
  const ready = await tolerateMissingTable(() => tolerateMissingColumn(async () => (await q("SELECT 1 FROM bank_notices LIMIT 0"), true), false), false);
  const [connection, bound] = await Promise.all([
    getConnection().catch(() => null),
    ready
      ? q<{ n: number }>("SELECT COUNT(*) AS n FROM bank_accounts WHERE notify_mid IS NOT NULL AND notify_source IS NOT NULL AND archived_at IS NULL")
      : Promise.resolve([]),
  ]);
  const line = {
    connected: connection?.status === "connected",
    workerOnline: connection?.workerSeenAt != null && Date.now() - connection.workerSeenAt < WORKER_STALE_MS,
  };
  if (!ready) return { ready, view, page: 1, pages: 1, counts: { review: 0, matched: 0, all: 0 }, notices: [], bound: 0, line, can: { link: false } };

  const where = view === "review" ? "n.status = 'review'" : view === "matched" ? "n.status = 'matched'" : "1 = 1";
  const [counts, total] = await Promise.all([
    q<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM bank_notices GROUP BY status"),
    q<{ n: number }>(`SELECT COUNT(*) AS n FROM bank_notices n WHERE ${where}`),
  ]);
  const pages = Math.max(1, Math.ceil(Number(total[0]?.n ?? 0) / PAGE));
  const current = Math.min(Math.max(1, page), pages);
  const rows = await q<Row>(
    `SELECT n.*, e.name AS handler, a.bank_code, a.account_name FROM bank_notices n
     LEFT JOIN employees e ON e.id = n.handled_by
     LEFT JOIN bank_accounts a ON a.id = n.bank_account_id
     WHERE ${where} ORDER BY n.received_at DESC, n.id DESC LIMIT ? OFFSET ?`,
    PAGE,
    (current - 1) * PAGE,
  );

  // The deposits each notice waiting for review could be matched to: its account, near its time, not paid by another notice.
  // Asked side by side, not one after another: each is a round trip to the database.
  const waiting = rows.filter((x) => x.status === "review" && x.amount !== null && x.bank_account_id !== null);
  const lists = await Promise.all(
    waiting.map((r) => {
      const at = Number(r.received_at);
      return q<Candidate>(
        `SELECT d.id, d.user_id, d.amount, d.status, d.created_at, d.notice_id, u.phone FROM deposits d JOIN users u ON u.id = d.user_id
         WHERE d.bank_account_id = ? AND d.method = 'bank' AND d.notice_id IS NULL AND d.created_at BETWEEN ? AND ?
         ORDER BY ABS(d.amount - ?), d.created_at DESC LIMIT 8`,
        r.bank_account_id,
        at - 2 * 24 * 3_600_000,
        at + 3_600_000,
        r.amount,
      );
    }),
  );
  const candidates = new Map<number, (Candidate & { suggested: boolean })[]>(
    waiting.map((r, i) => [Number(r.id), lists[i].map((c) => ({ ...c, suggested: Number(c.id) === Number(r.suggested_deposit_id) }))]),
  );

  const n = (s: string) => Number(counts.find((c) => c.status === s)?.n ?? 0);
  return {
    ready,
    view,
    page: current,
    pages,
    counts: { review: n("review"), matched: n("matched"), all: counts.reduce((s, c) => s + Number(c.n), 0) },
    bound: Number(bound[0]?.n ?? 0),
    line,
    can: { link: can(viewer, "finance.deposit") },
    notices: rows.map((r) => ({
      id: Number(r.id),
      source: r.source,
      kind: r.kind,
      status: r.status,
      reason: r.reason,
      amount: r.amount === null ? null : Number(r.amount),
      balance: r.balance === null ? null : Number(r.balance),
      bankAt: r.bank_at === null ? null : Number(r.bank_at),
      receivedAt: Number(r.received_at),
      account: r.bank_account_id === null ? null : { bankCode: r.bank_code ?? r.source, hint: r.account_hint ?? "", name: r.account_name ?? "" },
      hint: r.account_hint,
      from: r.from_name !== null || r.from_account !== null ? [r.from_name, r.from_account, r.from_bank].filter(Boolean).join(" ") : null,
      text: r.text,
      depositId: r.deposit_id === null ? null : Number(r.deposit_id),
      matchedBy: r.matched_by,
      handler: r.handler,
      handledNote: r.handled_note,
      candidates: (candidates.get(Number(r.id)) ?? []).map((c) => ({
        id: Number(c.id),
        amount: Number(c.amount),
        status: c.status,
        createdAt: Number(c.created_at),
        phone: maskPhone(c.phone),
        suggested: c.suggested,
      })),
    })),
  };
}

export type BankNoticesPage = Awaited<ReturnType<typeof getBankNoticesPage>>;

/** The Telegram page: the settings without the token, and how the message queue stands. */
export async function getTelegramPage() {
  await requireEmployee("settings.manage");
  await io();
  return telegramView();
}

export type TelegramPage = Awaited<ReturnType<typeof getTelegramPage>>;
