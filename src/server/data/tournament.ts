import "server-only";
import { io } from "next/cache";
import { addDays } from "@/core/rules/time";
import { tournamentWeek } from "@/domain/activities";
import { can } from "@/server/services/employee-auth";
import { getSetting } from "@/server/services/settings";
import { results, settleFrom, standings, type Placing, type Result } from "@/server/services/tournament";
import { requireEmployee } from "@/server/session";
import { contactView } from "./admin";

/** Ended weeks the page looks back over, so a week nobody settled is not forgotten. */
const LOOK_BACK = 4;

/**
 * The tournament page: its settings, this week's standings as they are now, and the weeks just ended,
 * each either settled (its places, paid, skipped or waiting) or not yet (how it would settle, and from when).
 */
export async function getTournamentPage() {
  const viewer = await requireEmployee("promotions.manage");
  await io();
  const now = Date.now();
  const settings = (await getSetting("activities")).tournament;
  const week = tournamentWeek(now);
  const ended = Array.from({ length: LOOK_BACK }, (_, i) => addDays(week.key, -7 * (i + 1)));
  const [current, settled, previews] = await Promise.all([standings(week.key, settings), results(ended), Promise.all(ended.map((key) => standings(key, settings)))]);
  const view = contactView(viewer);
  const masked = <T extends Placing>(p: T): T => ({ ...p, phone: view.phone(p.phone) });
  return {
    settings,
    week: { key: week.key, last: week.last, endsAt: week.endsAt },
    current: current.map(masked),
    weeks: ended.map((key, i) => {
      const rows: Result[] = settled.filter((r) => r.week === key).map(masked);
      return { key, last: addDays(key, 6), settleFrom: settleFrom(key), settled: rows.length > 0, rows, preview: rows.length > 0 ? [] : previews[i].map(masked) };
    }),
    now,
    /** paying moves money: members.adjust */
    canPay: can(viewer, "members.adjust"),
    /** links to member pages */
    members: can(viewer, "members.view"),
  };
}

export type TournamentPage = Awaited<ReturnType<typeof getTournamentPage>>;
