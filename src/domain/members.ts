/**
 * Closing a member account ("delete" in the back office) keeps every transaction; it is only allowed
 * when nothing is left that the member or the house would still owe, credit in the pussy888 game
 * included.
 */
export interface CloseState {
  balance: number;
  cashback: number;
  affiliate: number;
  /** satang in the member's pussy888 account; null when pussy888 could not say */
  gameCredit: number | null;
  /** credit transfers still waiting for pussy888's answer */
  openTransfers: number;
  /** deposits awaiting transfer or review */
  openDeposits: number;
  pendingWithdrawals: number;
}

export type CloseBlocker = "balance" | "cashback" | "affiliate" | "game" | "transfers" | "deposits" | "withdrawals";

export function closeBlockers(s: CloseState): CloseBlocker[] {
  const out: CloseBlocker[] = [];
  if (s.balance !== 0) out.push("balance");
  if (s.cashback !== 0) out.push("cashback");
  if (s.affiliate !== 0) out.push("affiliate");
  if (s.gameCredit === null || s.gameCredit !== 0) out.push("game");
  if (s.openTransfers > 0) out.push("transfers");
  if (s.openDeposits > 0) out.push("deposits");
  if (s.pendingWithdrawals > 0) out.push("withdrawals");
  return out;
}
