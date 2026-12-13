import "server-only";
import { io } from "next/cache";
import { redact } from "@/domain/redact";
import { readReference } from "@/domain/reference";
import { q, tolerateMissingColumn } from "@/server/db";
import { pussy888Hidden } from "@/server/pussy888";
import { can } from "@/server/services/employee-auth";
import { requireEmployee } from "@/server/session";
import { contactView } from "./admin";

/** "?, ?" for a list of values. */
const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/**
 * What a reference staff paste stands for: a pussy888 credit order, a deposit (its gateway reference or
 * transaction, or "DP000123"), a withdrawal (its payout reference, or "WD000123"), the pussy888 transfers
 * those made, and every money movement that names it. A UUID is found in either of its forms. Exact
 * matches only, on indexed columns.
 */
export async function lookupReference(typed: string) {
  const viewer = await requireEmployee("finance.view");
  await io();
  const { query, forms, refs, deposit: dp, withdrawal: wd } = readReference(typed);
  /** links to member pages only for staff who may open them */
  const members = can(viewer, "members.view");
  const empty = { query, members, transfers: [], deposits: [], withdrawals: [], ledger: [] };
  if (!query) return empty;
  const view = contactView(viewer);
  const hidden = pussy888Hidden();

  const [transfers, deposits, withdrawals, ledger] = await Promise.all([
    q<{
      id: number;
      order_id: string;
      user_id: number;
      username: string;
      amount: number;
      reason: string;
      status: string;
      code: number | null;
      message: string | null;
      ref: string | null;
      checks: number;
      created_at: number;
      finished_at: number | null;
      name: string;
      phone: string | null;
      staff: string | null;
    }>(
      `SELECT t.id, t.order_id, t.user_id, t.username, t.amount, t.reason, t.status, t.code, t.message, t.ref, t.checks, t.created_at, t.finished_at,
              u.name, u.phone, COALESCE(s.username, s.name) AS staff
       FROM game_transfers t JOIN users u ON u.id = t.user_id LEFT JOIN employees s ON s.id = t.actor_id
       WHERE t.order_id IN (${marks(forms.length)}) OR t.ref IN (${marks(refs.length)}) ORDER BY t.id DESC LIMIT 10`,
      ...forms,
      ...refs,
    ),
    tolerateMissingColumn(
      () =>
        q<{
          id: number;
          user_id: number;
          amount: number;
          status: string;
          method: string | null;
          gateway_ref: string | null;
          gateway_txn_id: string | null;
          gateway_status: string | null;
          note: string | null;
          created_at: number;
          reviewed_at: number | null;
          name: string;
          phone: string | null;
          gateway: string | null;
        }>(
          `SELECT d.id, d.user_id, d.amount, d.status, d.method, d.gateway_ref, d.gateway_txn_id, d.gateway_status, d.note, d.created_at, d.reviewed_at,
                  u.name, u.phone, g.name AS gateway
           FROM deposits d JOIN users u ON u.id = d.user_id LEFT JOIN payment_gateways g ON g.id = d.gateway_id
           WHERE d.gateway_ref IN (${marks(forms.length)}) OR d.gateway_txn_id IN (${marks(forms.length)})${dp !== null ? " OR d.id = ?" : ""} LIMIT 5`,
          ...forms,
          ...forms,
          ...(dp !== null ? [dp] : []),
        ),
      [],
    ),
    tolerateMissingColumn(
      () =>
        q<{
          id: number;
          user_id: number;
          amount: number;
          status: string;
          payout_method: string | null;
          payout_ref: string | null;
          payout_status: string | null;
          note: string | null;
          created_at: number;
          reviewed_at: number | null;
          name: string;
          phone: string | null;
          gateway: string | null;
        }>(
          `SELECT w.id, w.user_id, w.amount, w.status, w.payout_method, w.payout_ref, w.payout_status, w.note, w.created_at, w.reviewed_at,
                  u.name, u.phone, g.name AS gateway
           FROM withdrawals w JOIN users u ON u.id = w.user_id LEFT JOIN payment_gateways g ON g.id = w.payout_gateway_id
           WHERE w.payout_ref IN (${marks(forms.length)})${wd !== null ? " OR w.id = ?" : ""} LIMIT 5`,
          ...forms,
          ...(wd !== null ? [wd] : []),
        ),
      [],
    ),
    q<{
      id: number;
      user_id: number;
      wallet: string;
      type: string;
      amount: number;
      balance_after: number;
      ref: string;
      note: string | null;
      created_at: number;
      name: string;
      phone: string | null;
      staff: string | null;
    }>(
      `SELECT t.id, t.user_id, t.wallet, t.type, t.amount, t.balance_after, t.ref, t.note, t.created_at, u.name, u.phone, s.name AS staff
       FROM transactions t JOIN users u ON u.id = t.user_id LEFT JOIN employees s ON s.id = t.actor_id
       WHERE t.ref IN (${marks(refs.length)}) ORDER BY t.id DESC LIMIT 50`,
      ...refs,
    ),
  ]);

  const person = <T extends { phone: string | null }>(r: T) => ({ ...r, phone: view.phone(r.phone) });
  return {
    query,
    members,
    // pussy888's own words, without its address or the agent's account (see redact).
    transfers: transfers.map((t) => person({ ...t, amount: Number(t.amount), message: redact(t.message, hidden) })),
    deposits: deposits.map((d) => person({ ...d, amount: Number(d.amount) })),
    withdrawals: withdrawals.map((w) => person({ ...w, amount: Number(w.amount) })),
    ledger: ledger.map((r) => person({ ...r, amount: Number(r.amount), balance_after: Number(r.balance_after) })),
  };
}

export type Lookup = Awaited<ReturnType<typeof lookupReference>>;
