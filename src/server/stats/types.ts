/**
 * Summary documents (MongoDB `stats_*` collections). All money is integer satang, exactly as in
 * MariaDB. Game figures come from game_daily_stats (pussy888's reports, per day); money moves from
 * deposits, withdrawals and transactions.
 */

export interface MoneyDay {
  n: number;
  sum: number;
  /** 24 Bangkok hours */
  hours: number[];
}

export interface GameDay {
  /** members who played */
  players: number;
  /** satang bet */
  bets: number;
  /** satang the house won (negative: the members won) */
  houseWin: number;
}

export interface DayStats {
  /** Bangkok day number: floor((ms + offset) / DAY) */
  _id: number;
  builtAt: number;
  game: GameDay;
  /** "wallet:type" → sum of amounts, by created_at */
  tx: Record<string, number>;
  /** approved, by reviewed_at */
  deposits: MoneyDay;
  withdrawals: MoneyDay;
  /** real (not simulated) members who joined */
  members: number;
  /** members who joined through a referral link */
  referred: number;
  /** first deposits approved that day: count and the first approved amount of each */
  ftd: { n: number; sum: number };
}

/** One member on one day: what they bet and the house result, and their money moves. */
export interface UserDay {
  _id: string;
  d: number;
  u: number;
  bets: number;
  houseWin: number;
  dep: number;
  wd: number;
  /** referral income credited that day */
  affEarn: number;
}

export type UserTotals = Pick<UserDay, "u" | "bets" | "houseWin" | "dep" | "wd" | "affEarn">;

export interface BuiltSpan {
  days: DayStats[];
  users: UserDay[];
}
