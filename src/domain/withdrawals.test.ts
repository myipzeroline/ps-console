import { describe, expect, test } from "vitest";
import { LATE_GRACE, canPayByHand, canRefund, nextWithdrawalStep, payoutInFlight, leftToPay } from "./withdrawals";

const now = 1_765_500_000_000;
const w = (over: Partial<{ status: string; amount: number; payout_method: string | null; payout_status: string | null; payout_at: number | null; payout_paid: number | null }> = {}) => ({
  status: "pending",
  amount: 1_200_00,
  payout_method: null,
  payout_status: null,
  payout_at: null,
  payout_paid: null,
  ...over,
});

describe("a withdrawal while a gateway payout is out", () => {
  test("is the gateway's while the money may still move", () => {
    for (const s of ["sending", "unknown", "pending", "processing", "pending_review", "in_review"]) {
      expect(payoutInFlight(w({ payout_status: s, payout_at: now }), now)).toBe(true);
    }
    // expired can still turn into success: a day's grace
    expect(payoutInFlight(w({ payout_status: "expired", payout_at: now - LATE_GRACE + 1 }), now)).toBe(true);
    expect(payoutInFlight(w({ payout_status: "expired", payout_at: now - LATE_GRACE - 1 }), now)).toBe(false);
    expect(payoutInFlight(w({ payout_status: "failed", payout_at: now }), now)).toBe(false);
    expect(payoutInFlight(w(), now)).toBe(false);
  });

  test("can be paid by hand or refunded only when nothing is out", () => {
    expect(canPayByHand(w(), now)).toBe(true);
    expect(canRefund(w(), now)).toBe(true);
    expect(canPayByHand(w({ payout_status: "processing", payout_at: now }), now)).toBe(false);
    expect(canRefund(w({ payout_status: "processing", payout_at: now }), now)).toBe(false);
    expect(canPayByHand(w({ payout_status: "failed", payout_at: now }), now)).toBe(true);
    expect(canRefund(w({ payout_status: "failed", payout_at: now }), now)).toBe(true);
    expect(canPayByHand(w({ status: "approved" }), now)).toBe(false);
    expect(canRefund(w({ status: "rejected" }), now)).toBe(false);
  });

  test("part delivered: staff pay the rest by hand and cannot refund", () => {
    const part = w({ payout_status: "partial_success", payout_at: now, payout_paid: 800_00 });
    expect(canPayByHand(part, now)).toBe(true);
    expect(canRefund(part, now)).toBe(false);
    expect(leftToPay(part)).toBe(400_00);
    expect(leftToPay(w())).toBe(1_200_00);
  });
});

describe("what a payout does to its withdrawal", () => {
  test("paid or part paid while pending", () => {
    expect(nextWithdrawalStep(w(), { state: "paid" })).toBe("paid");
    expect(nextWithdrawalStep(w(), { state: "partial" })).toBe("partial");
    expect(nextWithdrawalStep(w({ status: "approved", payout_method: "gateway" }), { state: "paid" })).toBe("note");
  });

  test("a failed or reversed payout puts a pending withdrawal back in the staff queue", () => {
    expect(nextWithdrawalStep(w(), { state: "failed" })).toBe("back");
    expect(nextWithdrawalStep(w(), { state: "reversed" })).toBe("back");
  });

  test("money the gateway took back after paying makes the withdrawal unpaid again", () => {
    expect(nextWithdrawalStep(w({ status: "approved", payout_method: "gateway" }), { state: "reversed" })).toBe("unpaid");
    // paid by hand: the gateway has nothing to say about it
    expect(nextWithdrawalStep(w({ status: "approved", payout_method: "manual" }), { state: "reversed" })).toBe("note");
  });

  test("open or late payouts change nothing yet", () => {
    expect(nextWithdrawalStep(w(), { state: "open" })).toBe("note");
    expect(nextWithdrawalStep(w(), { state: "late" })).toBe("note");
  });
});
