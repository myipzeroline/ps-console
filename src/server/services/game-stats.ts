import "server-only";
import { addDays, dayKey, dayStartMs, HOUR } from "@/core/rules/time";
import { q, q1, run, tx } from "@/server/db";
import { playerDays, playerTotals } from "@/server/pussy888";
import { getSetting } from "./settings";
import { move } from "./wallet";

/**
 * What each member bet and what the house won per day, copied from pussy888's reports into
 * game_daily_stats. It feeds the promotion turnover requirement (bets count down
 * `users.turnover_required`), the referral commission (a share of the referred members' bets), the
 * weekly cashback (a share of a week's net loss), the dashboard and the reports.
 *
 * pussy888 groups its reports by its own calendar day, so a day here is pussy888's day.
 */

/** Rows of one member's days, written so that bets are taken off the turnover requirement exactly once. */
export async function saveMemberDays(userId: number, days: { day: string; bets: number; houseWin: number }[], now = Date.now()) {
  for (const d of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day)) continue;
    await tx(async () => {
      const row = await q1<{ counted_bets: number }>("SELECT counted_bets FROM game_daily_stats WHERE day_key = ? AND user_id = ? FOR UPDATE", d.day, userId);
      if (!row && d.bets === 0 && d.houseWin === 0) return;
      const counted = Number(row?.counted_bets ?? 0);
      const delta = Math.max(0, d.bets - counted);
      await run(
        `INSERT INTO game_daily_stats (day_key, user_id, bets, house_win, counted_bets, synced_at) VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE bets = VALUES(bets), house_win = VALUES(house_win), counted_bets = GREATEST(counted_bets, VALUES(counted_bets)), synced_at = VALUES(synced_at)`,
        d.day,
        userId,
        d.bets,
        d.houseWin,
        Math.max(counted, d.bets),
        now,
      );
      if (delta > 0) await run("UPDATE users SET turnover_required = GREATEST(0, turnover_required - ?) WHERE id = ? AND turnover_required > 0", delta, userId);
    });
  }
}

/** One member, read live (yesterday and today): before a withdrawal checks the turnover requirement. */
export async function syncMember(userId: number, now = Date.now()): Promise<boolean> {
  const account = await q1<{ username: string }>("SELECT username FROM game_accounts WHERE user_id = ?", userId);
  if (!account) return false;
  const today = dayKey(now);
  await saveMemberDays(userId, await playerDays(account.username, addDays(today, -1), today), now);
  return true;
}

const SYNC_STATUS = "game_stats_sync";
/** How often the scheduler reads the reports. */
export const SYNC_EVERY = 10 * 60_000;

/**
 * Every member who played yesterday or today, as pussy888's agent report lists them, read day by day.
 * Yesterday stays in the window all of today, so late rows for it are picked up before it is paid on.
 */
export async function syncGameStats(now = Date.now()): Promise<{ players: number; failed: number }> {
  const today = dayKey(now);
  const from = addDays(today, -1);
  const played = await playerTotals(from, today);
  const names = [...new Set(played.map((p) => p.username))];
  const accounts = names.length
    ? await q<{ user_id: number; username: string }>("SELECT user_id, username FROM game_accounts WHERE username IN (?)", names)
    : [];
  let failed = 0;
  let next = 0;
  // A few at a time: one report call per member.
  const worker = async () => {
    while (next < accounts.length) {
      const a = accounts[next++];
      try {
        await saveMemberDays(a.user_id, await playerDays(a.username, from, today), now);
      } catch (error) {
        failed++;
        console.error(`[game-stats] ${a.username}:`, error instanceof Error ? error.message : error);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await run(
    "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
    SYNC_STATUS,
    JSON.stringify({ players: accounts.length, failed, from, to: today }),
    now,
  );
  return { players: accounts.length, failed };
}

export async function lastStatsSync(): Promise<{ at: number; players: number; failed: number } | null> {
  const row = await q1<{ value: string; updated_at: number }>("SELECT `value`, updated_at FROM system_status WHERE name = ?", SYNC_STATUS);
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as { players: number; failed: number };
    return { at: Number(row.updated_at), players: v.players, failed: v.failed };
  } catch {
    return null;
  }
}

/** A day's referral commission is paid this long after the day ends (its report is final by then). */
export const REFERRAL_DELAY = 6 * HOUR;

/**
 * Referral commission: the referrer earns rewards.aff1Bp of each referred member's bets, and the
 * referrer's referrer rewards.aff2Bp, into the referral wallet, once per finished day. A day's rows are
 * marked paid in the same transaction as the credit, so nothing is paid twice; rows found at a 0 rate
 * are marked too (a later rate change never pays old days).
 */
export async function payReferralCommission(now = Date.now()): Promise<number> {
  const { aff1Bp, aff2Bp } = await getSetting("rewards");
  const due = await q<{ day_key: string }>(
    "SELECT DISTINCT day_key FROM game_daily_stats WHERE aff_paid_at IS NULL AND day_key < ? ORDER BY day_key LIMIT 3",
    dayKey(now),
  );
  let paid = 0;
  for (const { day_key: day } of due) {
    if (dayStartMs(addDays(day, 1)) + REFERRAL_DELAY > now) break;
    const rows = await q<{ user_id: number; bets: number; upline1_id: number | null; upline2_id: number | null }>(
      `SELECT s.user_id, s.bets, u.upline1_id, u.upline2_id FROM game_daily_stats s JOIN users u ON u.id = s.user_id
       WHERE s.day_key = ? AND s.aff_paid_at IS NULL ORDER BY s.user_id LIMIT 2000`,
      day,
    );
    if (rows.length === 0) continue;
    const earn = new Map<number, number>();
    const add = (id: number | null, bets: number, bp: number) => {
      if (!id || bp <= 0) return;
      const x = Math.floor((bets * bp) / 10_000);
      if (x > 0) earn.set(id, (earn.get(id) ?? 0) + x);
    };
    for (const r of rows) {
      add(r.upline1_id, Number(r.bets), aff1Bp);
      add(r.upline2_id, Number(r.bets), aff2Bp);
    }
    await tx(async () => {
      const marked = await run(
        "UPDATE game_daily_stats SET aff_paid_at = ? WHERE day_key = ? AND aff_paid_at IS NULL AND user_id IN (?)",
        now,
        day,
        rows.map((r) => r.user_id),
      );
      if (marked.changes !== rows.length) throw new Error(`referral commission for ${day}: rows changed while paying`);
      const open = earn.size
        ? new Set((await q<{ id: number }>("SELECT id FROM users WHERE id IN (?) AND status <> 'closed'", [...earn.keys()])).map((u) => u.id))
        : new Set<number>();
      for (const [userId, amount] of earn) {
        if (!open.has(userId)) continue;
        await move(userId, "affiliate", amount, "aff_earn", { ref: `AFF${day}`, note: `ค่าแนะนำเพื่อนจากยอดเล่นวันที่ ${day}`, now });
        paid++;
      }
    });
  }
  return paid;
}

/** Bets counted for a member's turnover since a time (for the member page). */
export async function betsSince(userId: number, sinceDay: string): Promise<number> {
  const r = await q1<{ s: number | null }>("SELECT SUM(bets) AS s FROM game_daily_stats WHERE user_id = ? AND day_key >= ?", userId, sinceDay);
  return Number(r?.s ?? 0);
}
