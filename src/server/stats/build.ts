import "server-only";
import { addDays, BKK_OFFSET_MS, DAY, HOUR } from "@/core/rules/time";
import { q, q1 } from "@/server/db";
import { dayOf, dayStartOf, emptyDay } from "./derive";
import type { BuiltSpan, DayStats, UserDay } from "./types";

/**
 * Builds summary documents from MariaDB, grouped by Bangkok day (or hour) so a finished day can be
 * stored and summed later. Game figures are per day only (pussy888 reports days, not hours).
 */

const DK = (col: string) => `((${col} + ${BKK_OFFSET_MS}) DIV ${DAY})`;
const HK = (col: string) => `((${col} + ${BKK_OFFSET_MS}) DIV ${HOUR})`;
const num = (v: number | string | null | undefined) => Number(v ?? 0);

/** "YYYY-MM-DD" of a Bangkok day number. */
export const keyOfDay = (d: number) => addDays("1970-01-01", d);
/** Bangkok day number of "YYYY-MM-DD". */
export const dayOfKey = (key: string) => dayOf(Date.parse(`${key}T12:00:00+07:00`));

/** Days `from`..`to` (inclusive, Bangkok day numbers) with every member's day. */
export async function buildSpan(from: number, to: number, now = Date.now()): Promise<BuiltSpan> {
  const span = [dayStartOf(from), dayStartOf(to + 1)];
  const keys = [keyOfDay(from), keyOfDay(to)];
  const [games, tx, affEarn, deposits, withdrawals, members, referred, ftd] = await Promise.all([
    q<{ day_key: string; user_id: number; bets: number | null; house_win: number | null }>(
      "SELECT day_key, user_id, bets, house_win FROM game_daily_stats WHERE day_key >= ? AND day_key <= ?",
      ...keys,
    ),
    q<{ dk: number; wallet: string; type: string; s: number | null }>(
      `SELECT ${DK("created_at")} AS dk, wallet, type, SUM(amount) AS s
       FROM transactions WHERE created_at >= ? AND created_at < ? GROUP BY dk, wallet, type`,
      ...span,
    ),
    q<{ dk: number; user_id: number; s: number | null }>(
      `SELECT ${DK("created_at")} AS dk, user_id, SUM(amount) AS s
       FROM transactions WHERE created_at >= ? AND created_at < ? AND type = 'aff_earn' GROUP BY dk, user_id`,
      ...span,
    ),
    q<{ hk: number; user_id: number; n: number; s: number | null }>(
      `SELECT ${HK("reviewed_at")} AS hk, user_id, COUNT(*) AS n, SUM(amount) AS s
       FROM deposits WHERE status = 'approved' AND reviewed_at >= ? AND reviewed_at < ? GROUP BY hk, user_id`,
      ...span,
    ),
    q<{ hk: number; user_id: number; n: number; s: number | null }>(
      `SELECT ${HK("reviewed_at")} AS hk, user_id, COUNT(*) AS n, SUM(amount) AS s
       FROM withdrawals WHERE status = 'approved' AND reviewed_at >= ? AND reviewed_at < ? GROUP BY hk, user_id`,
      ...span,
    ),
    q<{ dk: number; n: number }>(
      `SELECT ${DK("created_at")} AS dk, COUNT(*) AS n FROM users
       WHERE role = 'member' AND is_simulated = 0 AND created_at >= ? AND created_at < ? GROUP BY dk`,
      ...span,
    ),
    q<{ dk: number; n: number }>(
      `SELECT ${DK("created_at")} AS dk, COUNT(*) AS n FROM users
       WHERE role = 'member' AND upline1_id IS NOT NULL AND created_at >= ? AND created_at < ? GROUP BY dk`,
      ...span,
    ),
    q<{ dk: number; n: number; s: number | null }>(
      `SELECT ${DK("u.first_deposit_at")} AS dk, COUNT(*) AS n,
              SUM((SELECT x.amount FROM deposits x WHERE x.user_id = u.id AND x.status = 'approved' ORDER BY x.reviewed_at LIMIT 1)) AS s
       FROM users u WHERE u.first_deposit_at >= ? AND u.first_deposit_at < ? GROUP BY dk`,
      ...span,
    ),
  ]);

  const days = new Map<number, DayStats>();
  for (let d = from; d <= to; d++) days.set(d, emptyDay(d, now));
  const day = (dk: number) => days.get(num(dk));
  const slot = (hk: number) => {
    const d = Math.floor(num(hk) / 24);
    return { x: days.get(d), h: num(hk) - d * 24 };
  };
  const users = new Map<string, UserDay>();
  const user = (dk: number, u: number): UserDay => {
    const id = `${num(dk)}:${num(u)}`;
    let x = users.get(id);
    if (!x) {
      x = { _id: id, d: num(dk), u: num(u), bets: 0, houseWin: 0, dep: 0, wd: 0, affEarn: 0 };
      users.set(id, x);
    }
    return x;
  };

  for (const r of games) {
    const d = dayOfKey(r.day_key);
    const x = day(d);
    if (!x) continue;
    const bets = num(r.bets);
    const houseWin = num(r.house_win);
    if (bets > 0) x.game.players++;
    x.game.bets += bets;
    x.game.houseWin += houseWin;
    Object.assign(user(d, r.user_id), { bets, houseWin });
  }
  for (const r of tx) {
    const x = day(r.dk);
    if (x) x.tx[`${r.wallet}:${r.type}`] = num(r.s);
  }
  for (const [rows, key] of [
    [deposits, "deposits"],
    [withdrawals, "withdrawals"],
  ] as const) {
    for (const r of rows) {
      const { x, h } = slot(r.hk);
      if (!x) continue;
      x[key].n += num(r.n);
      x[key].sum += num(r.s);
      x[key].hours[h] += num(r.s);
      const u = user(x._id, r.user_id);
      if (key === "deposits") u.dep += num(r.s);
      else u.wd += num(r.s);
    }
  }
  for (const r of members) {
    const x = day(r.dk);
    if (x) x.members = num(r.n);
  }
  for (const r of referred) {
    const x = day(r.dk);
    if (x) x.referred = num(r.n);
  }
  for (const r of ftd) {
    const x = day(r.dk);
    if (x) x.ftd = { n: num(r.n), sum: num(r.s) };
  }
  for (const r of affEarn) if (day(r.dk)) user(r.dk, r.user_id).affEarn = num(r.s);

  return { days: [...days.values()], users: [...users.values()] };
}

/** Days to rebuild because pussy888's figures for them were read again since `sinceMs`. */
export async function changedDays(sinceMs: number): Promise<number[]> {
  const rows = await q<{ day_key: string }>("SELECT DISTINCT day_key FROM game_daily_stats WHERE synced_at >= ?", sinceMs);
  return rows.map((r) => dayOfKey(r.day_key));
}

/** The first day anything happened (play, members, money), or null on an empty install. */
export async function firstDay(): Promise<number | null> {
  const r = await q1<{ m: number | null; g: string | null }>(
    `SELECT LEAST(COALESCE((SELECT MIN(created_at) FROM users WHERE role = 'member'), 9e15),
                  COALESCE((SELECT MIN(created_at) FROM transactions), 9e15)) AS m,
            (SELECT MIN(day_key) FROM game_daily_stats) AS g`,
  );
  const m = num(r?.m);
  const days = [m > 0 && m < 9e15 ? dayOf(m) : null, r?.g ? dayOfKey(r.g) : null].filter((d): d is number => d !== null);
  return days.length ? Math.min(...days) : null;
}
