import "server-only";
import { uuidv7 } from "@/domain/uuid";
import { canPayByHand, nextWithdrawalStep } from "@/domain/withdrawals";
import { q, q1, run, tx } from "@/server/db";
import { activeGateways, gatewayById, servesMember, type Gateway } from "@/server/payments/gateways";
import { providerOf, type Payout } from "@/server/payments/providers";
import { audit } from "./audit";
import { queuePush } from "./push";

/**
 * Withdrawals paid through a payment gateway (staff press "send through the gateway"). The payout's
 * outcome comes from the gateway itself (GET after a callback, and a regular check), never from a
 * callback body: paid → the withdrawal is paid; failed or taken back → it returns to the staff queue.
 * While a payout is out, staff can neither pay by hand nor refund (domain/withdrawals.ts).
 */

type Actor = { id: number; ip: string | null };

export type PayoutRow = {
  id: number;
  user_id: number;
  amount: number;
  status: string;
  bank_code: string;
  bank_account: string;
  bank_name: string;
  payout_method: string | null;
  payout_gateway_id: number | null;
  payout_ref: string | null;
  payout_txn_id: string | null;
  payout_status: string | null;
  payout_by: number | null;
  payout_at: number | null;
  payout_paid: number | null;
};
const COLUMNS =
  "id, user_id, amount, status, bank_code, bank_account, bank_name, payout_method, payout_gateway_id, payout_ref, payout_txn_id, payout_status, payout_by, payout_at, payout_paid";

const OPEN_EVERY = 60_000;
const LATE_EVERY = 5 * 60_000;
const LATE_FOR = 24 * 60 * 60_000;
/** a payout the gateway never heard of (the create got lost) counts as failed after this */
const LOST_AFTER = 15 * 60_000;

/** Gateways that can pay this withdrawal: serve the member, take the member's bank, and the amount. */
export function payoutGateways(all: Gateway[], w: { phone: string | null; bank_code: string; amount: number }): Gateway[] {
  return all.filter((g) => {
    const p = providerOf(g.provider);
    return !!p && servesMember(g, w.phone) && !!p.platformOf(w.bank_code) && p.payoutAmountOk(w.amount) && w.amount >= p.payoutLimits.min && w.amount <= p.payoutLimits.max;
  });
}

export type SendResult =
  | { ok: true; state: "sent" | "unknown" }
  | { ok: false; error: "notFound" | "busy" | "noGateway" } | { ok: false; error: "rejected"; code: string; message: string };

/** The payout's reference at the gateway (merchant_ref_id): a UUID version 7, time first. */
const newRef = (now: number) => uuidv7(now);

/** Staff send a pending withdrawal to a gateway. The row is claimed first; no transaction is held while the gateway answers. */
export async function sendWithdrawalToGateway(id: number, gatewayId: number, actor: Actor, now = Date.now()): Promise<SendResult> {
  const all = await activeGateways();
  const claimed = await tx(async () => {
    const w = await q1<PayoutRow & { phone: string | null }>(
      `SELECT ${COLUMNS.split(", ").map((c) => `w.${c}`).join(", ")}, u.phone FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.id = ? FOR UPDATE`,
      id,
    );
    if (!w) return { ok: false as const, error: "notFound" as const };
    // Not pending, a payout still out, or partly paid already (the rest is paid by hand).
    if (!canPayByHand(w, now) || w.payout_status === "partial_success") return { ok: false as const, error: "busy" as const };
    const gw = payoutGateways(all, { phone: w.phone, bank_code: w.bank_code, amount: Number(w.amount) }).find((g) => g.id === gatewayId);
    if (!gw) return { ok: false as const, error: "noGateway" as const };
    const ref = newRef(now);
    await run(
      `UPDATE withdrawals SET payout_method = 'gateway', payout_gateway_id = ?, payout_ref = ?, payout_status = 'sending', payout_txn_id = NULL,
         payout_by = ?, payout_at = ?, payout_checked_at = ?, payout_paid = NULL, payout_fee = NULL WHERE id = ?`,
      gw.id,
      ref,
      actor.id,
      now,
      now,
      id,
    );
    return { ok: true as const, w: { ...w, payout_method: "gateway", payout_gateway_id: gw.id, payout_ref: ref, payout_status: "sending", payout_by: actor.id, payout_at: now }, gw };
  });
  if (!claimed.ok) return { ok: false, error: claimed.error };
  const { w, gw } = claimed;
  const provider = providerOf(gw.provider)!;
  const r = await provider.createPayout(gw.creds!, {
    ref: w.payout_ref!,
    amount: Number(w.amount),
    payee: { bankCode: w.bank_code, account: w.bank_account, name: w.bank_name },
    customerKey: `pm-${w.user_id}`,
  });
  if (r.ok) {
    await applyPayout(w, r.payout, now);
    await audit(actor.id, "withdraw.payout", `withdrawal:${id}`, { gateway: gw.id, ref: w.payout_ref, status: r.payout.status, amount: Number(w.amount) }, now, actor.ip);
    return { ok: true, state: "sent" };
  }
  if (r.reason === "rejected") {
    // Nothing was sent: back in the queue for staff (another try, by hand, or a refund).
    await run("UPDATE withdrawals SET payout_status = 'failed', payout_checked_at = ? WHERE id = ? AND payout_ref = ?", now, id, w.payout_ref);
    await audit(actor.id, "withdraw.payout", `withdrawal:${id}`, { gateway: gw.id, ref: w.payout_ref, refused: r.code }, now, actor.ip);
    return { ok: false, error: "rejected", code: r.code, message: r.message };
  }
  // No clear answer: the payout may exist. It stays "out" until the regular check finds it by reference.
  await run("UPDATE withdrawals SET payout_status = 'unknown', payout_checked_at = ? WHERE id = ? AND payout_ref = ?", now, id, w.payout_ref);
  await audit(actor.id, "withdraw.payout", `withdrawal:${id}`, { gateway: gw.id, ref: w.payout_ref, unknown: r.code }, now, actor.ip);
  return { ok: true, state: "unknown" };
}

/** Act on what the gateway says about a withdrawal's payout. */
export async function applyPayout(w: PayoutRow, payout: Payout, now: number): Promise<string> {
  if (w.payout_ref && payout.ref && payout.ref !== w.payout_ref) return `payout ${payout.txnId} belongs to ${payout.ref}`;
  const step = nextWithdrawalStep(w, payout);
  const fields = "payout_status = ?, payout_txn_id = COALESCE(payout_txn_id, ?), payout_paid = COALESCE(?, payout_paid), payout_fee = COALESCE(?, payout_fee), payout_checked_at = ?";
  const values = [payout.status.slice(0, 20), payout.txnId, payout.paid, payout.fee, now];
  const actorId = Number(w.payout_by ?? 0) || null;
  if (step === "paid") {
    const changed = (await run(`UPDATE withdrawals SET status = 'approved', reviewed_at = ?, reviewed_by = ?, ${fields} WHERE id = ? AND status = 'pending'`, now, actorId, ...values, w.id)).changes;
    if (changed && actorId) await audit(actorId, "withdraw.approve", `withdrawal:${w.id}`, { amount: Number(w.amount), by: "gateway", ref: w.payout_ref, txn: payout.txnId, fee: payout.fee }, now, null);
    if (changed) await queuePush(Number(w.user_id), "withdraw_ok", { amount: Number(w.amount) }, `withdraw_ok:${w.id}`, now);
    return "paid";
  }
  if (step === "unpaid") {
    // The gateway took the money back after paying: the member never got it, so it is owed again.
    await run(`UPDATE withdrawals SET status = 'pending', reviewed_at = NULL, ${fields} WHERE id = ? AND status = 'approved'`, ...values, w.id);
    if (actorId) await audit(actorId, "withdraw.payout.reversed", `withdrawal:${w.id}`, { amount: Number(w.amount), ref: w.payout_ref, status: payout.status }, now, null);
    console.warn(`[payouts] withdrawal ${w.id}: ${payout.status} after it was paid; back in the queue`);
    return "unpaid";
  }
  if (payout.state === "paid" && w.status === "approved" && w.payout_method === "manual") {
    // Staff paid it by hand after the payout failed, and the gateway paid it too: money to recover.
    console.warn(`[payouts] withdrawal ${w.id} was paid by hand and now by the gateway as well (${payout.txnId})`);
    if (actorId) await audit(actorId, "withdraw.payout.twice", `withdrawal:${w.id}`, { amount: Number(w.amount), ref: w.payout_ref, txn: payout.txnId }, now, null);
  }
  await run(`UPDATE withdrawals SET ${fields} WHERE id = ?`, ...values, w.id);
  return step;
}

/** Each stored payout callback marks its withdrawal for an immediate check. */
export async function processPayoutEvents(now = Date.now()): Promise<number> {
  const events = await q<{ id: number; gateway_id: number; txn_id: string; merchant_ref: string | null }>(
    "SELECT id, gateway_id, txn_id, merchant_ref FROM payment_events WHERE processed_at IS NULL AND kind = 'payout' ORDER BY id LIMIT 100",
  );
  for (const e of events) {
    const w = await q1<{ id: number }>(
      "SELECT id FROM withdrawals WHERE payout_gateway_id = ? AND (payout_txn_id = ? OR payout_ref = ?) ORDER BY id DESC LIMIT 1",
      e.gateway_id,
      e.txn_id,
      e.merchant_ref ?? "",
    );
    if (w) await run("UPDATE withdrawals SET payout_checked_at = NULL WHERE id = ?", w.id);
    await run("UPDATE payment_events SET processed_at = ?, result = ? WHERE id = ?", now, w ? `check withdrawal ${w.id}` : "no matching withdrawal", e.id);
  }
  return events.length;
}

/** Ask the gateway about payouts that need it: marked by a callback, still out, or expired within a day. */
export async function reconcilePayouts(now = Date.now()): Promise<number> {
  const rows = await q<PayoutRow>(
    `SELECT ${COLUMNS} FROM withdrawals
     WHERE payout_ref IS NOT NULL AND (
       -- marked by a callback: also withdrawals since paid by hand, so a late gateway payment shows up as paid twice
       payout_checked_at IS NULL
       OR (payout_status IN ('sending','unknown','pending','processing','pending_review','in_review') AND payout_checked_at < ?)
       OR (payout_status = 'expired' AND payout_at > ? AND payout_checked_at < ?))
     ORDER BY payout_checked_at IS NOT NULL, payout_checked_at, id
     LIMIT 20`,
    now - OPEN_EVERY,
    now - LATE_FOR,
    now - LATE_EVERY,
  );
  const touch = (id: number) => run("UPDATE withdrawals SET payout_checked_at = ? WHERE id = ?", now, id);
  let checked = 0;
  for (const w of rows) {
    const gw = w.payout_gateway_id ? await gatewayById(Number(w.payout_gateway_id)) : null;
    const provider = gw ? providerOf(gw.provider) : null;
    if (!gw?.creds || !provider || !w.payout_ref) {
      await touch(w.id);
      continue;
    }
    const r = await provider.getPayout(gw.creds, { txnId: w.payout_txn_id, ref: w.payout_ref });
    if (!r.ok) {
      await touch(w.id);
      continue;
    }
    if (!r.payout) {
      // The gateway never got it (the create was lost on the way): after a while it counts as not sent.
      const lost = (w.payout_status === "sending" || w.payout_status === "unknown") && now - Number(w.payout_at ?? now) > LOST_AFTER;
      if (lost) await run("UPDATE withdrawals SET payout_status = 'failed', payout_checked_at = ? WHERE id = ?", now, w.id);
      else await touch(w.id);
      continue;
    }
    const result = await applyPayout(w, r.payout, now);
    if (result !== "note") console.info(`[payouts] withdrawal ${w.id}: ${r.payout.status} → ${result}`);
    checked++;
  }
  return checked;
}

