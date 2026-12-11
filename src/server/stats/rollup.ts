import "server-only";
import { DAY, MINUTE } from "@/core/rules/time";
import { COLL, mongoDb } from "@/server/mongo";
import { buildSpan, changedDays, firstDay } from "./build";
import { dayOf, planRollup } from "./derive";
import { isCurrent, spans } from "./load";
import { saveSpan, type RollupMeta } from "./store";
import type { DayStats } from "./types";

/** Changes are looked for this far behind the last run, to catch slow commits. */
const LOOKBACK = 10 * MINUTE;
/** Days rebuilt per run beyond today and yesterday (changed days first, then backfill). */
const BUDGET = 6;

/** One scheduler run: today, days whose pussy888 figures were read again, and a slice of missing history. */
export async function rollupStats(now = Date.now()): Promise<void> {
  const db = await mongoDb();
  if (!db) return;
  const metas = db.collection<RollupMeta>(COLL.statsMeta);
  const meta = (await metas.findOne({ _id: "rollup" })) ?? { _id: "rollup", cursor: now - DAY, dirty: [], ranAt: 0, complete: false };
  const today = dayOf(now);
  const dirty = [...new Set([...meta.dirty, ...(await changedDays(meta.cursor - LOOKBACK))])].filter((d) => d < today);

  const first = await firstDay();
  const missing: number[] = [];
  if (first !== null) {
    const docs = await db
      .collection<DayStats>(COLL.statsDays)
      .find({ _id: { $gte: first, $lt: today } }, { projection: { _id: 1, builtAt: 1 } })
      .toArray();
    const current = new Set(docs.filter((x) => isCurrent(x, now)).map((x) => x._id));
    for (let d = today - 1; d >= first; d--) if (!current.has(d)) missing.push(d);
  }

  const plan = planRollup({ now, changed: dirty, missing, budget: BUDGET });
  for (const [from, to] of spans(plan)) await saveSpan(db, await buildSpan(from, to, now));
  const done = new Set(plan);

  await metas.updateOne(
    { _id: "rollup" },
    { $set: { cursor: now, dirty: dirty.filter((d) => !done.has(d)), ranAt: now, complete: missing.every((d) => done.has(d)) } },
    { upsert: true },
  );
}

/** `npm run db -- stats-rebuild`: every day from the first activity to today. */
export async function rebuildAllStats(log: (line: string) => void, now = Date.now()): Promise<number> {
  const db = await mongoDb();
  if (!db) throw new Error("MONGODB_URL is not set or MongoDB cannot be reached");
  const first = await firstDay();
  const today = dayOf(now);
  let days = 0;
  if (first !== null) {
    for (let from = first; from <= today; from += 31) {
      const to = Math.min(from + 30, today);
      await saveSpan(db, await buildSpan(from, to, now));
      days += to - from + 1;
      log(`  days ${from - first + 1}..${to - first + 1} of ${today - first + 1}`);
    }
  }
  await db
    .collection<RollupMeta>(COLL.statsMeta)
    .updateOne({ _id: "rollup" }, { $set: { cursor: now, dirty: [], ranAt: now, complete: true } }, { upsert: true });
  log(`stats rebuilt: ${days} day(s)`);
  return days;
}
