import "server-only";
import { io } from "next/cache";
import { bucketsOf, resolveRange } from "@/domain/periods";
import { formatDayMonth } from "@/i18n/format";
import { getI18n } from "@/i18n/rsc";
import { q, q1 } from "@/server/db";
import { activityBuckets, maybe, NONE } from "@/server/stats/activities";
import { can } from "@/server/services/employee-auth";
import { recentLevelUps } from "@/server/services/levels";
import { requireEmployee } from "@/server/session";
import { contactView } from "./admin";

/**
 * The point activities over a period, for the activities dashboard: the wheel (spins, points spent, credit
 * won), the daily check-in and missions (points given), the shop (points traded, credit paid) and VIP
 * level-ups (bonuses), as totals and per hour or day, with the latest wins, trades and level-ups. For staff
 * who see the dashboard and run promotions or read reports.
 */
export async function getActivityDashboard(input: { period?: string; from?: string; to?: string }) {
  const viewer = await requireEmployee("dashboard.view");
  if (!can(viewer, "promotions.manage")) await requireEmployee("reports.view");
  const { lang } = await getI18n();
  await io();
  const now = Date.now();
  const range = resolveRange(input, now) ?? resolveRange({ period: "7d" }, now)!;
  const [buckets, people, wins, trades, levelUps] = await Promise.all([
    activityBuckets(range),
    // Members who did anything with the activities in the period (each of them once).
    maybe(
      async () =>
        Number(
          (
            await q1<{ n: number }>(
              `SELECT COUNT(DISTINCT user_id) AS n FROM (
                 SELECT user_id FROM wheel_spins WHERE created_at >= ? AND created_at < ?
                 UNION ALL SELECT user_id FROM member_checkins WHERE created_at >= ? AND created_at < ?
                 UNION ALL SELECT user_id FROM member_redemptions WHERE created_at >= ? AND created_at < ?
                 UNION ALL SELECT user_id FROM member_missions WHERE created_at >= ? AND created_at < ?
               ) x`,
              ...Array.from({ length: 4 }, () => [range.startMs, range.endMs]).flat(),
            )
          )?.n ?? 0,
        ),
      null as number | null,
    ),
    maybe(
      () =>
        q<{ id: number; user_id: number; amount: number; at: number; name: string; phone: string | null }>(
          `SELECT w.id, w.user_id, w.prize AS amount, w.created_at AS at, u.name, u.phone
           FROM wheel_spins w JOIN users u ON u.id = w.user_id WHERE w.prize > 0 ORDER BY w.id DESC LIMIT 10`,
        ),
      [],
    ),
    maybe(
      () =>
        q<{ id: number; user_id: number; points: number; credit: number; created_at: number; name: string; phone: string | null }>(
          `SELECT r.id, r.user_id, r.points, r.credit, r.created_at, u.name, u.phone
           FROM member_redemptions r JOIN users u ON u.id = r.user_id ORDER BY r.id DESC LIMIT 10`,
        ),
      [],
    ),
    maybe(() => recentLevelUps(10), []),
  ]);

  const { wheel: W, checkins: C, shop: S, missions: M, levels: L } = buckets;
  const at = (m: Map<number, typeof NONE>, key: number) => m.get(key) ?? NONE;
  const chart = bucketsOf(range, (ms) => formatDayMonth(ms, lang)).map(({ key, label }) => ({
    label,
    spins: at(W, key).n,
    checkins: at(C, key).n,
    trades: at(S, key).n,
    missions: at(M, key).n,
    given: at(C, key).a + at(M, key).a,
    spent: at(W, key).a + at(S, key).a,
    wheelPaid: at(W, key).b,
    shopPaid: at(S, key).b,
    levelPaid: at(L, key).b,
  }));
  const sum = (m: Map<number, typeof NONE>, f: keyof typeof NONE) => [...m.values()].reduce((s, r) => s + r[f], 0);
  const view = contactView(viewer);
  return {
    serverNow: now,
    range,
    totals: {
      spins: sum(W, "n"),
      wheelPoints: sum(W, "a"),
      wheelPaid: sum(W, "b"),
      checkins: sum(C, "n"),
      checkinPoints: sum(C, "a"),
      trades: sum(S, "n"),
      shopPoints: sum(S, "a"),
      shopPaid: sum(S, "b"),
      missions: sum(M, "n"),
      missionPoints: sum(M, "a"),
      levelUps: sum(L, "n"),
      levelPaid: sum(L, "b"),
      people,
    },
    chart,
    wins: wins.map((w) => ({
      id: Number(w.id),
      userId: Number(w.user_id),
      name: w.name,
      phone: view.phone(w.phone),
      amount: Number(w.amount),
      at: Number(w.at),
    })),
    trades: trades.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      name: r.name,
      phone: view.phone(r.phone),
      points: Number(r.points),
      credit: Number(r.credit),
      at: Number(r.created_at),
    })),
    levelUps: levelUps.map((u) => ({ ...u, phone: view.phone(u.phone) })),
    /** links to member pages */
    members: can(viewer, "members.view"),
  };
}

export type ActivityDashboard = Awaited<ReturnType<typeof getActivityDashboard>>;
