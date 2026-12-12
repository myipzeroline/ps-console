import "server-only";
import { io } from "next/cache";
import { maskPhone } from "@/domain/banks";
import { previousRange, resolveRange, type DateRange } from "@/domain/periods";
import { BKK_OFFSET_MS } from "@/core/rules/time";
import { q, q1 } from "@/server/db";
import { can } from "@/server/services/employee-auth";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDayMonth } from "@/i18n/format";
import { getI18n } from "@/i18n/rsc";
import { schedulerState } from "@/server/services/scheduler";
import { mongoPing } from "@/server/mongo";
import { getAgent, pussy888Config } from "@/server/pussy888";
import { lastStatsSync, SYNC_EVERY } from "@/server/services/game-stats";
import { seriesOf, sumGame, sumMoney, sumTx, AFFILIATE_TYPES, CASHBACK_TYPES } from "@/server/stats/derive";
import { rangeStats, type RangeStats } from "@/server/stats/store";
import { depositChannels, gatewayPayouts, gatewayRequests, lineMatches, moneyFlow, noticesToReview } from "@/server/stats/flow";
import { requireEmployee } from "@/server/session";

/** Play over the range from pussy888's daily reports (see server/stats). */
async function gameTotals(s: RangeStats) {
  const g = sumGame(s.days);
  return { turnover: g.bets, ggr: g.houseWin, players: await s.players() };
}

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

function moneyTotals(s: RangeStats) {
  const m = sumMoney(s.days);
  return { deposits: m.deposits, withdrawals: m.withdrawals, newMembers: m.members, firstDeposits: m.ftd.n };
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

async function queues() {
  const r = await q1<{ dn: number; ds: number | null; wn: number; ws: number | null; open: number }>(
    `SELECT
       (SELECT COUNT(*) FROM deposits WHERE status = 'pending') AS dn,
       (SELECT SUM(amount) FROM deposits WHERE status = 'pending') AS ds,
       (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') AS wn,
       (SELECT SUM(amount) FROM withdrawals WHERE status = 'pending') AS ws,
       (SELECT COUNT(*) FROM game_transfers WHERE status IN ('pending','unknown') AND updated_at < ?) AS open`,
    Date.now() - 5 * 60_000,
  );
  return {
    deposits: { n: r?.dn ?? 0, sum: r?.ds ?? 0 },
    withdrawals: { n: r?.wn ?? 0, sum: r?.ws ?? 0 },
    /** pussy888 transfers still without an answer after 5 minutes */
    openTransfers: Number(r?.open ?? 0),
  };
}

/** Money members hold in the website's wallets (their game credit is held by pussy888). */
async function liabilities() {
  const r = await q1<{ b: number | null; c: number | null; a: number | null; n: number }>(
    "SELECT SUM(balance) AS b, SUM(cashback_balance) AS c, SUM(affiliate_balance) AS a, COUNT(*) AS n FROM users WHERE role = 'member' AND is_simulated = 0",
  );
  return { balance: r?.b ?? 0, cashback: r?.c ?? 0, affiliate: r?.a ?? 0, members: r?.n ?? 0 };
}

export interface HealthCheck {
  id: string;
  label: string;
  state: "good" | "warning" | "critical";
  detail: string;
}

/** The agent's credit and how long pussy888 took to say it; null when pussy888 is not configured. */
async function agentProbe(): Promise<{ ok: true; balance: number; credits: number; ms: number } | { ok: false; error: string } | null> {
  if (!pussy888Config()) return null;
  const t0 = performance.now();
  try {
    const agent = await getAgent();
    return { ok: true, balance: agent.balance, credits: agent.credits, ms: Math.round(performance.now() - t0) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 80) : "error" };
  }
}

async function health(now: number, t: Dict, agent: Awaited<ReturnType<typeof agentProbe>>): Promise<HealthCheck[]> {
  const c = t.admin.dashboard.checks;
  const t0 = performance.now();
  const ping = await q1<{ v: string }>("SELECT VERSION() AS v");
  const dbMs = Math.round(performance.now() - t0);
  const [mongo, sched, sync] = await Promise.all([
    mongoPing(),
    q1<{ value: string; updated_at: number }>("SELECT `value`, updated_at FROM system_status WHERE name = 'scheduler'"),
    lastStatsSync(),
  ]);
  const schedAge = sched ? now - sched.updated_at : Infinity;
  const local = schedulerState();
  const mem = process.memoryUsage();
  const syncAge = sync ? now - sync.at : Infinity;
  return [
    {
      id: "db",
      label: c.db,
      state: dbMs < 50 ? "good" : dbMs < 250 ? "warning" : "critical",
      detail: fmt(c.dbDetail, { version: ping?.v?.split("-")[0] ?? "MariaDB", ms: dbMs }),
    },
    {
      id: "game",
      label: c.game,
      state: !agent ? "critical" : agent.ok ? (agent.ms < 1000 ? "good" : "warning") : "critical",
      detail: !agent ? c.gameOff : agent.ok ? fmt(c.gameDetail, { ms: agent.ms }) : fmt(c.gameDown, { error: agent.error }),
    },
    {
      id: "sync",
      label: c.sync,
      state: syncAge < 3 * SYNC_EVERY ? (sync && sync.failed > 0 ? "warning" : "good") : "warning",
      detail: sync ? fmt(c.syncDetail, { m: Math.max(0, Math.round(syncAge / 60_000)), n: sync.players }) : c.syncNever,
    },
    {
      id: "mongo",
      label: c.mongo,
      state: mongo.state === "up" ? (mongo.ms < 50 ? "good" : mongo.ms < 250 ? "warning" : "critical") : mongo.state === "off" ? "warning" : "critical",
      detail: mongo.state === "up" ? fmt(c.mongoDetail, { version: mongo.version, ms: mongo.ms }) : mongo.state === "off" ? c.mongoOff : c.mongoDown,
    },
    {
      id: "scheduler",
      label: c.scheduler,
      state: schedAge < 90_000 ? "good" : schedAge < 300_000 ? "warning" : "critical",
      detail: Number.isFinite(schedAge) ? `${fmt(c.schedulerDetail, { s: Math.round(schedAge / 1000) })}${local.running ? "" : c.notHere}` : c.never,
    },
    {
      id: "app",
      label: c.app,
      state: mem.rss < 1.5 * 1024 ** 3 ? "good" : "warning",
      detail: fmt(c.appDetail, { version: process.version, mb: Math.round(mem.rss / 1024 ** 2), h: Math.round(process.uptime() / 3600) }),
    },
  ];
}

const change = (now: number, before: number) => (before === 0 ? (now === 0 ? 0 : null) : (now - before) / Math.abs(before));

export async function getDashboard(input: { period?: string; from?: string; to?: string }) {
  const viewer = await requireEmployee("dashboard.view");
  const { lang, t } = await getI18n();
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
  const [stats, statsPrev] = needStats ? await Promise.all([rangeStats(range, now), rangeStats(prev, now)]) : [null, null];
  const [game, gamePrev, players, queue, owed, agent] = await Promise.all([
    show.money && stats ? gameTotals(stats) : null,
    show.money && statsPrev ? gameTotals(statsPrev) : null,
    show.money && stats ? topPlayers(stats) : null,
    show.finance || show.money || show.game ? queues() : null,
    show.money ? liabilities() : null,
    agentProbe(),
  ]);
  const checks = await health(now, t, agent);
  const costs = show.money && stats ? rewardCosts(stats) : null;
  const money = (show.finance || show.members) && stats ? moneyTotals(stats) : null;
  const moneyPrev = (show.finance || show.members) && statsPrev ? moneyTotals(statsPrev) : null;
  const chart = (show.money || show.finance) && stats ? series(range, stats, lang) : null;
  // Money in and out against what usually happens, and how it came in and went out.
  const showFlow = show.money || show.finance;
  const [flow, channels, requests, payouts, line, notices] = showFlow
    ? await Promise.all([
        moneyFlow(range, now, (ms) => formatDayMonth(ms, lang)),
        depositChannels(range),
        gatewayRequests(range),
        gatewayPayouts(range),
        lineMatches(range),
        noticesToReview(),
      ])
    : [null, null, null, null, null, null];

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
    /** the agent's credit on pussy888 (what deposits are paid into the game from) */
    agent: show.game && agent?.ok ? { balance: agent.balance, credits: agent.credits } : null,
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
    gateway: requests && payouts ? { requests, payouts } : null,
    line,
    notices,
    players,
    queue,
    owed,
    health: checks,
    offset: BKK_OFFSET_MS,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
