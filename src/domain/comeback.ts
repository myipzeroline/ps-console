/**
 * Promotions for members coming back: staff set how many days without a deposit make a member "away"
 * (promotions.away_days; 0 = the promotion is for everyone). Counted from the member's last credited deposit,
 * so a member who never deposited is new, not coming back, and once they deposit again they are not away
 * any more: one return, one offer. The member site keeps the same rule (src/lib/comeback.ts there).
 */

const DAY = 86_400_000;

/** Whether a member whose last credited deposit was at `lastDepositAt` (null: never) counts as away at `at`. */
export function isComeback(lastDepositAt: number | null, at: number, awayDays: number): boolean {
  if (awayDays <= 0) return true;
  if (lastDepositAt === null) return false;
  return at - lastDepositAt >= awayDays * DAY;
}

/** Whole days since the last credited deposit; null for a member who never deposited. */
export const awayDaysOf = (lastDepositAt: number | null, at: number): number | null => (lastDepositAt === null ? null : Math.floor((at - lastDepositAt) / DAY));
