import "server-only";
import { bucketSql, type DateRange } from "@/domain/periods";
import { q } from "@/server/db";

/** A table one of the point activities writes may not exist yet (its migration, or its grant): read it as empty. */
export async function maybe<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if ([1146, 1142].includes((error as { errno?: number }).errno ?? 0)) return empty;
    throw error;
  }
}

/** One hour or day of one activity: how many times, and its two sums (see each table below). */
export type ActivityBucket = { n: number; a: number; b: number };

/**
 * The point activities per hour or day of a range (as `range.bucket` says), keyed like bucketsOf:
 * wheel (spins; a = points spent, b = credit won), checkins (a = points given), shop (a = points traded,
 * b = credit paid), missions (a = points given), levels (level-ups; b = bonuses paid).
 */
export async function activityBuckets(range: DateRange) {
  const per = async (table: string, a: string, b: string) => {
    const rows = await maybe(
      () =>
        q<{ k: number; n: number; a: number | null; b: number | null }>(
          `SELECT ${bucketSql(range, "created_at")} AS k, COUNT(*) AS n, ${a} AS a, ${b} AS b FROM ${table} WHERE created_at >= ? AND created_at < ? GROUP BY k`,
          range.startMs,
          range.endMs,
        ),
      [],
    );
    return new Map(rows.map((r) => [Number(r.k), { n: Number(r.n ?? 0), a: Number(r.a ?? 0), b: Number(r.b ?? 0) } satisfies ActivityBucket]));
  };
  const [wheel, checkins, shop, missions, levels] = await Promise.all([
    per("wheel_spins", "SUM(cost)", "SUM(prize)"),
    per("member_checkins", "SUM(points)", "NULL"),
    per("member_redemptions", "SUM(points)", "SUM(credit)"),
    per("member_missions", "SUM(points)", "NULL"),
    per("member_levels", "NULL", "SUM(bonus)"),
  ]);
  return { wheel, checkins, shop, missions, levels };
}

export const NONE: ActivityBucket = { n: 0, a: 0, b: 0 };
