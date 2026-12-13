import "server-only";
import { io } from "next/cache";
import { maskPhone } from "@/domain/banks";
import { previousRange, resolveRange, type DateRange } from "@/domain/periods";
import { BKK_OFFSET_MS } from "@/core/rules/time";
import { q } from "@/server/db";
import { can } from "@/server/services/employee-auth";
import type { Locale } from "@/i18n/config";
import { formatDayMonth } from "@/i18n/format";
import { getI18n } from "@/i18n/rsc";
import { seriesOf, sumTx, AFFILIATE_TYPES, CASHBACK_TYPES } from "@/server/stats/derive";
import { rangeStats, type RangeStats } from "@/server/stats/store";
import { change, gameTotals, jobsStalled, liabilities, moneyTotals, queues } from "@/server/stats/summary";
import { depositChannels, lineMatches, moneyFlow, noticesToReview, withdrawalOutcomes } from "@/server/stats/flow";
import { gatewayOverview } from "@/server/data/payments";
import { requireEmployee } from "@/server/session";

function rewardCosts(s: RangeStats) {
  const d = s.days;
  return {
    bonus: sumTx(d, ["bonus", "level_bonus"]),
    voucher: sumTx(d, ["voucher"]),
    prizes: sumTx(d, ["game"]),
    cashback: sumTx(d, CASHBACK_TYPES),
    affiliate: sumTx(d, AFFILIATE_TYPES),
    adjust: sumTx(d, ["adjust"]),
  };
}

/** Values per hour (one day) or per day, with every empty bucket present as zero. */
function series(r: DateRange, s: RangeStats, lang: Locale) {
  return seriesOf(r, s.days, (ms) => formatDayMonth(ms, lang));
}

export type DashboardSeries = ReturnType<typeof series>;

async function topPlayers(s: RangeStats) {
  const top = await s.users({ bettorsOnly: true, sortBy: "bets", limit: 10 });
  const rows = top.length ? await q<{ id: number; name: string; phone: string | null }>("SELECT id, name, phone FROM users WHERE id IN (?)", top.map((p) => p.u)) : [];
  const people = new Map(rows.map((r) => [r.id, r]));
  return top.map((p) => ({ id: p.u, name: people.get(p.u)?.name ?? "-", phone: maskPhone(people.get(p.u)?.phone ?? null), bets: p.bets, houseWin: p.houseWin }));
}

export async function getDashboard(input: { period?: string; from?: string; to?: string }) {
  const viewer = await requireEmployee("dashboard.view");
  const { lang } = await getI18n();
  await io();
  const now = Date.now();
  const range = resolveRange(input, now) ?? resolveRange({ period: "today" }, now)!;
  const prev = previousRange(range);
  const show = {
    money: can(viewer, "reports.view"),
    finance: can(viewer, "finance.view"),
    members: can(viewer, "members.view") || can(viewer, "reports.view"),
    game: can(viewer, "games.manage") || can(viewer, "reports.view"),
  };

  const needStats = show.money || show.finance || show.members;
  const showFlow = show.money || show.finance;
  // Everything that does not need the range's statistics is asked at the same time as them: each query is a
  // round trip to the database, and these do not wait on each other.
  const [[stats, statsPrev], [queue, owed, stalled], [flow, channels, outs, line, notices]] = await Promise.all([
    needStats ? Promise.all([rangeStats(range, now), rangeStats(prev, now)]) : Promise.resolve([null, null] as const),
    Promise.all([show.finance || show.money || show.game ? queues() : null, show.money ? liabilities() : null, jobsStalled(now)]),
    // Money in and out against what usually happens, and how it came in and went out.
    showFlow
      ? Promise.all([
          moneyFlow(range, now, (ms) => formatDayMonth(ms, lang)),
          depositChannels(range),
          withdrawalOutcomes(range),
          lineMatches(range),
          noticesToReview(),
        ])
      : Promise.resolve([null, null, null, null, null] as const),
  ]);
  const [game, gamePrev, players] = await Promise.all([
    show.money && stats ? gameTotals(stats) : null,
    show.money && statsPrev ? gameTotals(statsPrev) : null,
    show.money && stats ? topPlayers(stats) : null,
  ]);
  const costs = show.money && stats ? rewardCosts(stats) : null;
  const money = (show.finance || show.members) && stats ? moneyTotals(stats) : null;
  const moneyPrev = (show.finance || show.members) && statsPrev ? moneyTotals(statsPrev) : null;
  const chart = (show.money || show.finance) && stats ? series(range, stats, lang) : null;

  const rewardTotal = costs ? costs.bonus + costs.voucher + costs.prizes + costs.cashback + costs.affiliate : 0;
  return {
    serverNow: now,
    range,
    show,
    game: game && {
      ...game,
      margin: game.turnover > 0 ? game.ggr / game.turnover : null,
      ngr: game.ggr - rewardTotal,
      change: {
        turnover: change(game.turnover, gamePrev!.turnover),
        ggr: change(game.ggr, gamePrev!.ggr),
        players: change(game.players, gamePrev!.players),
      },
    },
    costs: costs && { ...costs, total: rewardTotal },
    money: money && {
      ...money,
      net: money.deposits.sum - money.withdrawals.sum,
      change: {
        deposits: change(money.deposits.sum, moneyPrev!.deposits.sum),
        withdrawals: change(money.withdrawals.sum, moneyPrev!.withdrawals.sum),
        newMembers: change(money.newMembers, moneyPrev!.newMembers),
        firstDeposits: change(money.firstDeposits, moneyPrev!.firstDeposits),
      },
    },
    chart,
    flow,
    channels,
    withdrawals: outs,
    line,
    notices,
    players,
    queue,
    owed,
    /** the automatic jobs have not run for 5 minutes */
    stalled,
    offset: BKK_OFFSET_MS,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

/**
 * The Payment Gateway dashboard: the period's QR payins and gateway payouts, overall and per gateway, for
 * staff who may see the dashboard and money figures (finance or reports, as the dashboard's money part).
 */
export async function getGatewayDashboard(input: { period?: string; from?: string; to?: string }) {
  const viewer = await requireEmployee("dashboard.view");
  if (!can(viewer, "reports.view")) await requireEmployee("finance.view");
  const { lang } = await getI18n();
  await io();
  const now = Date.now();
  const range = resolveRange(input, now) ?? resolveRange({ period: "today" }, now)!;
  const [gateway, stalled] = await Promise.all([gatewayOverview(range, (ms) => formatDayMonth(ms, lang)), jobsStalled(now)]);
  return {
    serverNow: now,
    range,
    gateway,
    /** the automatic jobs (QR crediting among them) have not run for 5 minutes */
    stalled,
    /** may open the Payment Gateway settings */
    manage: can(viewer, "banks.view"),
  };
}

export type GatewayDashboardData = Awaited<ReturnType<typeof getGatewayDashboard>>;
