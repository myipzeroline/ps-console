import { bucketsOf, type DateRange } from "@/domain/periods";
import { BKK_OFFSET_MS, DAY, MINUTE } from "@/core/rules/time";
import type { DayStats, UserTotals } from "./types";

/** Pure arithmetic over summary documents. Nothing here touches a database. */

export const dayOf = (ms: number) => Math.floor((ms + BKK_OFFSET_MS) / DAY);
export const dayStartOf = (d: number) => d * DAY - BKK_OFFSET_MS;

export function daysIn(r: DateRange): number[] {
  const out: number[] = [];
  for (let d = dayOf(r.startMs); dayStartOf(d) < r.endMs; d++) out.push(d);
  return out;
}

const hours = <T>(make: () => T): T[] => Array.from({ length: 24 }, make);

export function emptyDay(d: number, builtAt = 0): DayStats {
  return {
    _id: d,
    builtAt,
    game: { players: 0, bets: 0, houseWin: 0 },
    tx: {},
    deposits: { n: 0, sum: 0, hours: hours(() => 0) },
    withdrawals: { n: 0, sum: 0, hours: hours(() => 0) },
    members: 0,
    referred: 0,
    ftd: { n: 0, sum: 0 },
  };
}

/** Bets and the house result over the days (pussy888's reports). */
export function sumGame(days: DayStats[]) {
  let bets = 0;
  let houseWin = 0;
  for (const d of days) {
    bets += d.game.bets;
    houseWin += d.game.houseWin;
  }
  return { bets, houseWin };
}

/** Rewards earned. */
export const CASHBACK_TYPES = ["cashback_earn"] as const;
export const AFFILIATE_TYPES = ["aff_earn"] as const;

/** Cashback and referral rewards earned. */
export const rewardsEarned = (days: DayStats[]) => ({ cashback: sumTx(days, CASHBACK_TYPES), affiliate: sumTx(days, AFFILIATE_TYPES) });

/** Sum of transactions of the given types, optionally only from the given wallets. */
export function sumTx(days: DayStats[], types: readonly string[], wallets?: readonly string[]): number {
  let s = 0;
  for (const d of days) {
    for (const [key, amount] of Object.entries(d.tx)) {
      const [wallet, type] = key.split(":");
      if (types.includes(type) && (!wallets || wallets.includes(wallet))) s += amount;
    }
  }
  return s;
}

export function sumMoney(days: DayStats[]) {
  const out = { deposits: { n: 0, sum: 0 }, withdrawals: { n: 0, sum: 0 }, members: 0, referred: 0, ftd: { n: 0, sum: 0 } };
  for (const d of days) {
    out.deposits.n += d.deposits.n;
    out.deposits.sum += d.deposits.sum;
    out.withdrawals.n += d.withdrawals.n;
    out.withdrawals.sum += d.withdrawals.sum;
    out.members += d.members;
    out.referred += d.referred;
    out.ftd.n += d.ftd.n;
    out.ftd.sum += d.ftd.sum;
  }
  return out;
}

/**
 * Chart values per Bangkok hour (one-day ranges) or per day, every bucket present. pussy888 reports
 * play per day only, so hourly buckets carry no bets or house result (null).
 */
export function seriesOf(r: DateRange, days: DayStats[], label: (startMs: number) => string) {
  const byDay = new Map(days.map((x) => [x._id, x]));
  return bucketsOf(r, label).map((k) => {
    if (r.bucket === "hour") {
      const d = Math.floor(k.key / 24);
      const h = k.key - d * 24;
      const x = byDay.get(d);
      return {
        label: k.label,
        startMs: k.startMs,
        turnover: null as number | null,
        ggr: null as number | null,
        deposits: x?.deposits.hours[h] ?? 0,
        withdrawals: x?.withdrawals.hours[h] ?? 0,
      };
    }
    const x = byDay.get(k.key);
    return {
      label: k.label,
      startMs: k.startMs,
      turnover: (x?.game.bets ?? 0) as number | null,
      ggr: (x?.game.houseWin ?? 0) as number | null,
      deposits: x?.deposits.sum ?? 0,
      withdrawals: x?.withdrawals.sum ?? 0,
    };
  });
}

/** Per-member totals in order of first appearance (the same grouping MongoDB does with $group). */
export function groupUsers(rows: UserTotals[]): UserTotals[] {
  const out = new Map<number, UserTotals>();
  for (const r of rows) {
    const a = out.get(r.u);
    if (!a) {
      out.set(r.u, { u: r.u, bets: r.bets, houseWin: r.houseWin, dep: r.dep, wd: r.wd, affEarn: r.affEarn });
      continue;
    }
    a.bets += r.bets;
    a.houseWin += r.houseWin;
    a.dep += r.dep;
    a.wd += r.wd;
    a.affEarn += r.affEarn;
  }
  return [...out.values()];
}

/**
 * Which days one rollup run rebuilds: today always, yesterday again just after midnight (late
 * commits), then days whose pussy888 figures were read again, then missing days — newest first, at most
 * `budget` beyond today and yesterday.
 */
export function planRollup({ now, changed, missing, budget }: { now: number; changed: number[]; missing: number[]; budget: number }): number[] {
  const today = dayOf(now);
  const plan = [today];
  if (now - dayStartOf(today) < 15 * MINUTE) plan.push(today - 1);
  const extra = [...new Set(changed)].filter((d) => d < today && !plan.includes(d));
  const backfill = [...new Set(missing)].filter((d) => d < today && !plan.includes(d) && !extra.includes(d)).sort((a, b) => b - a);
  return [...plan, ...[...extra, ...backfill].slice(0, budget)];
}
