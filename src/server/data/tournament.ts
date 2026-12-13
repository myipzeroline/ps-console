import "server-only";
import { io } from "next/cache";
import { addDays, dayStartMs } from "@/core/rules/time";
import { tournamentWeek } from "@/domain/activities";
import { formatDayMonth } from "@/i18n/format";
import { getI18n } from "@/i18n/rsc";
import { can } from "@/server/services/employee-auth";
import { getSetting } from "@/server/services/settings";
import { results, settleFrom, standings, type Placing, type Result } from "@/server/services/tournament";
import { requireEmployee } from "@/server/session";
import { contactView } from "./admin";

/** The tournament's settings page: the settings alone (standings and payouts are on its dashboard). */
export async function getTournamentSettings() {
  await requireEmployee("promotions.manage");
  await io();
  return (await getSetting("activities")).tournament;
}

/** Ended weeks with their settle-and-pay rows on the dashboard, so a week nobody settled is not forgotten. */
const WORK_WEEKS = 4;
/** Ended weeks in the prizes chart. */
const CHART_WEEKS = 8;

/**
 * The tournament dashboard: this week's standings as they are now, the weeks just ended (each settled, with
 * its places paid, skipped or waiting, or not yet, with how it would settle and from when), and the prizes of
 * the last weeks. For staff who see the dashboard and run promotions or read reports; settling needs
 * promotions.manage and paying members.adjust.
 */
export async function getTournamentDashboard() {
  const viewer = await requireEmployee("dashboard.view");
  if (!can(viewer, "promotions.manage")) await requireEmployee("reports.view");
  const { lang } = await getI18n();
  await io();
  const now = Date.now();
  const settings = (await getSetting("activities")).tournament;
  const week = tournamentWeek(now);
  const ended = Array.from({ length: CHART_WEEKS }, (_, i) => addDays(week.key, -7 * (i + 1)));
  const work = ended.slice(0, WORK_WEEKS);
  const [current, settled, previews] = await Promise.all([standings(week.key, settings), results(ended), Promise.all(work.map((key) => standings(key, settings)))]);
  const view = contactView(viewer);
  const masked = <T extends Placing>(p: T): T => ({ ...p, phone: view.phone(p.phone) });
  const pending = settled.filter((r) => r.status === "pending");
  const amount = (rows: Result[]) => rows.reduce((s, r) => s + r.prize, 0);
  return {
    settings,
    week: { key: week.key, last: week.last, endsAt: week.endsAt },
    current: current.map(masked),
    weeks: work.map((key, i) => {
      const rows = settled.filter((r) => r.week === key).map(masked);
      return { key, last: addDays(key, 6), settleFrom: settleFrom(key), settled: rows.length > 0, rows, preview: rows.length > 0 ? [] : previews[i].map(masked) };
    }),
    /** prizes per ended week, oldest first */
    chart: [...ended].reverse().map((key) => {
      const rows = settled.filter((r) => r.week === key);
      return {
        label: formatDayMonth(dayStartMs(key), lang),
        paid: amount(rows.filter((r) => r.status === "paid")),
        pending: amount(rows.filter((r) => r.status === "pending")),
        skipped: amount(rows.filter((r) => r.status === "skipped")),
      };
    }),
    totals: {
      pool: settings.prizes.reduce((s, p) => s + p, 0),
      placed: current.length,
      places: settings.prizes.length,
      leader: current[0]?.bets ?? 0,
      pendingCount: pending.length,
      pendingAmount: amount(pending),
      paid: amount(settled.filter((r) => r.status === "paid")),
    },
    now,
    canSettle: can(viewer, "promotions.manage"),
    /** paying moves money: members.adjust */
    canPay: can(viewer, "members.adjust"),
    /** links to member pages */
    members: can(viewer, "members.view"),
  };
}

export type TournamentDashboard = Awaited<ReturnType<typeof getTournamentDashboard>>;
