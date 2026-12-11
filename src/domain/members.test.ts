import { expect, test } from "vitest";
import { closeBlockers } from "./members";

const clear = { balance: 0, cashback: 0, affiliate: 0, gameCredit: 0, openTransfers: 0, openDeposits: 0, pendingWithdrawals: 0 };

test("an account with no money and nothing open can be closed", () => {
  expect(closeBlockers(clear)).toEqual([]);
});

test("money left in any wallet blocks closing, not just the main balance", () => {
  expect(closeBlockers({ ...clear, cashback: 1 })).toEqual(["cashback"]);
  expect(closeBlockers({ ...clear, affiliate: 5 })).toEqual(["affiliate"]);
  expect(closeBlockers({ ...clear, balance: -1 })).toEqual(["balance"]);
});

test("credit in the pussy888 game blocks closing, and so does not being able to read it", () => {
  expect(closeBlockers({ ...clear, gameCredit: 1 })).toEqual(["game"]);
  expect(closeBlockers({ ...clear, gameCredit: null })).toEqual(["game"]);
});

test("open transfers, deposits, and withdrawals block closing", () => {
  expect(closeBlockers({ ...clear, openTransfers: 1, openDeposits: 1, pendingWithdrawals: 1 })).toEqual(["transfers", "deposits", "withdrawals"]);
});
