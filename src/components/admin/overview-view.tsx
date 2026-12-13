import { AlertTriangle } from "lucide-react";
import { Delta } from "@/components/admin/charts";
import { DashboardPeriod } from "@/components/admin/dashboard-period";
import { FlowChart } from "@/components/admin/flow-chart";
import { KpiStrip, type Kpi } from "@/components/admin/kpi-strip";
import {
  ActivitiesCard,
  BalancesCard,
  GatewayCard,
  LatestAdjustments,
  LatestDeposits,
  LatestWithdrawals,
  PartHead,
  TodoStrip,
  TournamentCard,
} from "@/components/admin/overview-parts";
import { ServerTimeSync } from "@/components/ui/clock";
import { formatBaht } from "@/core/rules/money";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatNumber } from "@/i18n/format";
import type { Overview } from "@/server/data/overview";

/**
 * The summary cards (the website's bank accounts, payment gateways, point activities, tournament) by how
 * many the viewer may see: four go two by two, then four across; three go three across, the third taking
 * the whole row on two columns. Written out whole so the styles are generated.
 */
const CARD_GRID: Record<number, string> = {
  1: "grid grid-cols-1 gap-5",
  2: "grid grid-cols-1 gap-5 lg:grid-cols-2",
  3: "grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3 lg:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1",
  4: "grid grid-cols-1 gap-5 lg:grid-cols-2 2xl:grid-cols-4",
};

/** The latest lists the same way: two side by side, three across from laptop widths (the third alone takes the row on two columns). */
const LIST_GRID: Record<number, string> = {
  1: "grid grid-cols-1 gap-5",
  2: "grid grid-cols-1 gap-5 lg:grid-cols-2",
  3: "grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3 lg:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1",
};

const baht = (satang: number) => `฿${formatBaht(satang, { decimals: "auto" })}`;
const signed = (satang: number) => `${satang < 0 ? "-" : ""}฿${formatBaht(Math.abs(satang), { decimals: "auto" })}`;

/**
 * The overview page's body: the period, the jobs waiting now, money in and out with the website's bank
 * accounts, the payment gateways, point activities and tournament in short, and the latest deposits,
 * withdrawals and staff top-ups. Parts the viewer may not see are left out (their data is null).
 */
export function OverviewView({ d, t, lang }: { d: Overview; t: Dict; lang: Locale }) {
  const db = t.admin.dashboard;
  const ov = db.overview;
  const fl = db.flow;
  const cards = [d.accounts, d.gateway, d.activities, d.tournament].filter(Boolean).length;
  const lists = [d.deposits, d.withdrawals, d.adjustments].filter(Boolean).length;
  return (
    <div className="flex flex-col gap-8">
      <ServerTimeSync serverNow={d.serverNow} />
      <div className="flex flex-col gap-4">
        <DashboardPeriod basePath="/" range={d.range} lang={lang} t={t} />
        {d.stalled && (
          <p role="alert" className="flex items-center gap-3 rounded-card bg-danger-soft px-4 py-3 text-sm text-danger">
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            {db.stalled}
          </p>
        )}
      </div>

      <TodoStrip d={d} t={t} />

      {(d.money || d.flow) && (
        <section aria-labelledby="ov-bank" className="flex flex-col gap-4">
          <PartHead id="ov-bank" title={ov.bank} href="/dashboard/bank" link={ov.bankLink} />
          {d.money && <KpiStrip items={moneyKpis(d, t)} />}
          {d.flow && (
            <FlowChart
              title={fmt(fl.unit, { when: d.flow.kind === "rolling" ? fl.rolling : d.flow.kind === "hours" ? db.hourly : db.daily })}
              points={d.flow.points}
              series={[
                { key: "deposits", label: db.depositSeries, color: "viz-1", area: true, total: d.flow.points.reduce((a, p) => a + p.deposits, 0) },
                { key: "withdrawals", label: db.withdrawSeries, color: "viz-2", total: d.flow.points.reduce((a, p) => a + p.withdrawals, 0) },
              ]}
              avgLabel={fl.avg7}
            />
          )}
        </section>
      )}

      {cards > 0 && (
        <div className={CARD_GRID[cards]}>
          {d.accounts && <BalancesCard d={d} t={t} />}
          {d.gateway && <GatewayCard d={d} t={t} />}
          {d.activities && <ActivitiesCard d={d} t={t} />}
          {d.tournament && <TournamentCard d={d} t={t} lang={lang} />}
        </div>
      )}

      {lists > 0 && (
        <div className={LIST_GRID[lists]}>
          {d.deposits && <LatestDeposits d={d} t={t} lang={lang} />}
          {d.withdrawals && <LatestWithdrawals d={d} t={t} lang={lang} />}
          {d.adjustments && <LatestAdjustments d={d} t={t} lang={lang} />}
        </div>
      )}
    </div>
  );
}

/** Money in, money out, what is left, the game's profit and new members over the period, against the period before. */
function moneyKpis(d: Overview, t: Dict): Kpi[] {
  const db = t.admin.dashboard;
  const ov = db.overview;
  const m = d.money!;
  const items = (n: number) => fmt(db.items, { n: formatNumber(n) });
  return [
    {
      key: "deposits",
      label: db.deposits,
      swatch: d.flow ? "viz-1" : undefined,
      value: baht(m.deposits.sum),
      delta: <Delta value={m.change.deposits} upIsGood />,
      sub: items(m.deposits.n),
    },
    {
      key: "withdrawals",
      label: db.withdrawals,
      swatch: d.flow ? "viz-2" : undefined,
      value: baht(m.withdrawals.sum),
      delta: <Delta value={m.change.withdrawals} upIsGood={null} />,
      sub: items(m.withdrawals.n),
    },
    { key: "net", label: db.flow.net, value: signed(m.net), tone: m.net < 0 ? "danger" : undefined, sub: db.flow.netHint },
    ...(d.game
      ? [
          {
            key: "ggr",
            label: ov.ggr,
            value: signed(d.game.ggr),
            tone: d.game.ggr < 0 ? ("danger" as const) : undefined,
            delta: <Delta value={d.game.change} upIsGood />,
            sub: fmt(ov.ggrHint, { amount: baht(d.game.turnover) }),
          },
        ]
      : []),
    {
      key: "members",
      label: db.newMembers,
      value: fmt(db.people, { n: formatNumber(m.newMembers) }),
      delta: <Delta value={m.change.newMembers} upIsGood />,
      sub: fmt(db.firstDeposits, { n: formatNumber(m.firstDeposits) }),
    },
  ];
}
