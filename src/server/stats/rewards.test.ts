import { describe, expect, test } from "vitest";
import { emptyDay, rewardsEarned } from "./derive";

describe("rewards earned", () => {
  test("counts what was earned into the reward wallets, not what members claimed from them", () => {
    const day = { ...emptyDay(1, 0), tx: { "cashback:cashback_earn": 100_00, "affiliate:aff_earn": 50_00, "balance:cashback_claim": 100_00, "cashback:cashback_claim": -100_00 } };
    expect(rewardsEarned([day])).toEqual({ cashback: 100_00, affiliate: 50_00 });
  });
});
