import type { PayoutState } from "@/server/payments/providers";

/**
 * Withdrawals paid through a payment gateway. Once a payout is out, the money may still move (a
 * failed payout can be pushed through the gateway's review, an expired one can still turn paid), so
 * the withdrawal belongs to the gateway: staff can neither pay it by hand nor refund it, or the
 * member could be paid twice.
 */

type Track = { status: string; amount: number; payout_method: string | null; payout_status: string | null; payout_at: number | null; payout_paid: number | null };

/** Gateway statuses (and our own "sending" / "unknown") while money may still move. */
const IN_FLIGHT = new Set(["sending", "unknown", "pending", "processing", "pending_review", "in_review"]);
/** An expired payout can still turn into success (a late transfer confirmation): a day's grace. */
export const LATE_GRACE = 24 * 60 * 60_000;

export function payoutInFlight(w: Pick<Track, "payout_status" | "payout_at">, now: number): boolean {
  if (!w.payout_status) return false;
  if (IN_FLIGHT.has(w.payout_status)) return true;
  return w.payout_status === "expired" && w.payout_at !== null && now - Number(w.payout_at) < LATE_GRACE;
}

/** Staff may record a payment by hand (the whole amount, or what a partial payout left). */
export const canPayByHand = (w: Pick<Track, "status" | "payout_status" | "payout_at">, now: number) => w.status === "pending" && !payoutInFlight(w, now);

/** Staff may reject and refund only what nobody has paid any of. */
export const canRefund = (w: Pick<Track, "status" | "payout_status" | "payout_at">, now: number) =>
  w.status === "pending" && !payoutInFlight(w, now) && w.payout_status !== "partial_success";

/** What is still owed to the member (satang). */
export const leftToPay = (w: Pick<Track, "amount" | "payout_status" | "payout_paid">) =>
  w.payout_status === "partial_success" ? Math.max(0, Number(w.amount) - Number(w.payout_paid ?? 0)) : Number(w.amount);

export type WithdrawalStep = "paid" | "partial" | "back" | "unpaid" | "note";

/** What a payout's state does to its withdrawal. */
export function nextWithdrawalStep(w: Pick<Track, "status" | "payout_method">, payout: { state: PayoutState }): WithdrawalStep {
  const pending = w.status === "pending";
  switch (payout.state) {
    case "paid":
      return pending ? "paid" : "note";
    case "partial":
      return pending ? "partial" : "note";
    case "failed":
      return pending ? "back" : "note";
    case "reversed":
      // Money the gateway took back after it was paid: the member never got it.
      if (pending) return "back";
      return w.status === "approved" && w.payout_method === "gateway" ? "unpaid" : "note";
    default:
      return "note";
  }
}
