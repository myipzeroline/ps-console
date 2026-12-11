import "server-only";
import { addDays, dayKey } from "@/core/rules/time";
import { dueWeeks, nextWeek, rebateOf, weekOf, weekRange } from "@/domain/weekly-cashback";
import { q, q1, run, tx } from "@/server/db";
import { levelFacts, levelIndex } from "./levels";
import { getSetting } from "./settings";
import { move } from "./wallet";

/**
 * Cashback: each member gets back a share of what they lost over a week (Monday to Sunday), paid into
 * the cashback wallet once the week is over. The share is their VIP level's rate while levels are on
 * (activities.levels), otherwise the one rate in settings (rewards.cashbackBp). Net loss is what the house
 * won from the member in pussy888 that week (game_daily_stats.house_win, from pussy888's reports); a
 * week the member did not lose pays nothing.
 */

const DONE = "weekly_cashback_done";
const PER_RUN = 200;

const readDone = async () => (await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", DONE))?.value ?? null;
const writeDone = (week: string, now: number) =>
  run(
    "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
    DONE,
    week,
    now,
  );

/** The first week anyone played, or null while nobody has. */
async function firstWeek(): Promise<string | null> {
  const row = await q1<{ d: string | null }>("SELECT MIN(day_key) AS d FROM game_daily_stats");
  return row?.d ? weekOf(Date.parse(`${row.d}T12:00:00+07:00`)) : null;
}

/**
 * Pays every finished week that is not paid yet, oldest first, a limited number of members per call.
 * Safe to call again: a member is paid once per week, and weeks missed while this was not running are
 * paid when it is back. Returns how many members were paid.
 */
export async function payWeeklyCashback(now = Date.now()): Promise<number> {
  let done = await readDone();
  if (!done) {
    // The first week anyone played; remembered, so the scan is not repeated.
    const first = await firstWeek();
    if (!first) return 0;
    done = addDays(first, -7);
    await writeDone(done, now);
  }
  const from = nextWeek(done);
  const flatBp = (await getSetting("rewards")).cashbackBp;
  const { levels } = await getSetting("activities");
  let paid = 0;
  for (const week of dueWeeks(from, now)) {
    const { end } = weekRange(week);
    const last = addDays(dayKey(end), -1);
    const rows = await q<{ user_id: number; net: number | string }>(
      `SELECT s.user_id, SUM(s.house_win) AS net FROM game_daily_stats s
       WHERE s.day_key >= ? AND s.day_key <= ?
         AND NOT EXISTS (SELECT 1 FROM cashback_weekly w WHERE w.user_id = s.user_id AND w.week_key = ?)
       GROUP BY s.user_id HAVING SUM(s.house_win) > 0
       ORDER BY s.user_id LIMIT ?`,
      week,
      last,
      week,
      PER_RUN,
    );
    const facts = levels.enabled && levels.tiers.length > 0 ? await levelFacts(rows.map((r) => Number(r.user_id))) : null;
    for (const r of rows) {
      const netLoss = Number(r.net);
      const f = facts?.get(Number(r.user_id));
      const bp = f ? levels.tiers[levelIndex(levels, f)].cashbackBp : flatBp;
      const amount = rebateOf(netLoss, bp);
      await tx(async () => {
        // The row first: a member already paid for the week is skipped, so a repeat pays nothing. Kept
        // even when it rounds to nothing, so that member is not looked at again.
        const added = await run("INSERT IGNORE INTO cashback_weekly (user_id, week_key, net_loss, bp, amount, created_at) VALUES (?, ?, ?, ?, ?, ?)", r.user_id, week, netLoss, bp, amount, now);
        if (added.changes === 1 && amount > 0) {
          await move(r.user_id, "cashback", amount, "cashback_earn", { ref: week, note: `คืนยอดเสียสุทธิสัปดาห์ ${week} - ${last}`, now });
          paid++;
        }
      });
    }
    // Members left in this week: continue next call, and later weeks wait their turn.
    if (rows.length === PER_RUN) return paid;
    await writeDone(week, now);
  }
  return paid;
}
