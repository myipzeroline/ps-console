import Link from "next/link";
import { AlertTriangle, ArrowRight, Banknote, CheckCircle2, Gamepad2, XCircle } from "lucide-react";
import { Suspense } from "react";
import { ColumnChart, Delta, Sparkline, SplitList } from "@/components/admin/charts";
import { FlowChart } from "@/components/admin/flow-chart";
import { KpiStrip } from "@/components/admin/kpi-strip";
import { LiveRefresh } from "@/components/admin/live-refresh";
import { ShareCard } from "@/components/admin/share-bars";
import { sharePercents } from "@/domain/flow";
import { PeriodFilter } from "@/components/admin/period-filter";
import { Table, Td, Th } from "@/components/admin/ui";
import { ServerTimeSync } from "@/components/ui/clock";
import { Card, Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { formatBaht } from "@/core/rules/money";
import { rangeLabel } from "@/domain/periods";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDate, formatNumber } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { cn } from "@/lib/cn";
import { getDashboard, type DashboardData, type HealthCheck } from "@/server/data/dashboard";

export const generateMetadata = () => titled((t) => t.admin.dashboard.title);

export default async function AdminDashboard({ searchParams }: PageProps<"/[lang]">) {
  const db = (await getI18n()).t.admin.dashboard;
  return (
    <>
      <PageHeader title={db.title} description={db.description} />
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <Skeleton className="h-9 w-full max-w-xl rounded-full" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Skeleton className="h-52 rounded-card" />
        <Skeleton className="h-52 rounded-card" />
      </div>
      <Skeleton className="h-72 rounded-card" />
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function DashboardBody({ searchParams }: { searchParams: PageProps<"/[lang]">["searchParams"] }) {
  const sp = await searchParams;
  const [d, { lang, t }] = await Promise.all([getDashboard({ period: one(sp.period), from: one(sp.from), to: one(sp.to) }), getI18n()]);
  const db = t.admin.dashboard;
  const per = t.admin.shell.period;
  const bucketWord = d.range.bucket === "hour" ? db.hourly : db.daily;
  const fl = db.flow;
  return (
    <div className="flex flex-col gap-8">
      <ServerTimeSync serverNow={d.serverNow} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PeriodFilter basePath="/" range={d.range} />
        <LiveRefresh label={fl.live} />
      </div>
      <p className="-mt-4 text-sm text-ink-2">
        {rangeLabel(d.range, per)} · {d.range.from === d.range.to ? formatDate(d.range.startMs, lang, "long") : fmt(per.range, { from: formatDate(d.range.startMs, lang), to: formatDate(d.range.endMs - 1, lang) })}
      </p>

      <ActionStrip d={d} t={t} />

      {d.money && <MoneyStrip d={d} t={t} />}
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
      {d.channels && d.gateway && <FlowCards d={d} t={t} />}

      {d.game && d.chart && (
        <section aria-labelledby="money" className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <h2 id="money" className="sr-only">
            {db.results}
          </h2>
          <Card className="flex flex-col justify-between gap-5 p-5">
            <div>
              <p className="text-sm text-ink-2">{db.ggr}</p>
              <p className={cn("mt-1 text-5xl leading-none font-semibold tracking-tight", d.game.ggr < 0 ? "text-danger" : "text-ink")}>
                {d.game.ggr < 0 ? "-" : ""}฿{formatBaht(Math.abs(d.game.ggr), { decimals: "auto" })}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Delta value={d.game.change.ggr} upIsGood />
                {d.game.margin !== null && <span className="text-xs text-ink-2">{fmt(db.margin, { pct: (d.game.margin * 100).toFixed(1) })}</span>}
              </div>
            </div>
            {d.range.bucket === "day" && <Sparkline values={d.chart.map((c) => c.ggr ?? 0)} className="h-10" />}
            <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
              <div>
                <dt className="text-ink-3">{db.ngr}</dt>
                <dd className={cn("mt-0.5 text-lg font-semibold", d.game.ngr < 0 ? "text-danger" : "text-ink")}>
                  <Money satang={d.game.ngr} decimals="auto" />
                </dd>
              </div>
              {d.agent && (
                <div>
                  <dt className="text-ink-3">{db.agent}</dt>
                  <dd className="mt-0.5 text-lg font-semibold text-ink">
                    <Money satang={d.agent.balance} decimals="auto" />
                  </dd>
                  <dd className="text-xs text-ink-3">{fmt(db.agentCredits, { n: (d.agent.credits / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</dd>
                  <dd className="text-xs text-ink-3">{db.agentHint}</dd>
                </div>
              )}
            </dl>
          </Card>

          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Tile label={db.turnover} value={<Money satang={d.game.turnover} decimals="auto" />} delta={<Delta value={d.game.change.turnover} upIsGood />} trend={d.range.bucket === "day" ? d.chart.map((c) => c.turnover ?? 0) : undefined} />
            <Tile label={db.players} value={fmt(db.people, { n: formatNumber(d.game.players) })} delta={<Delta value={d.game.change.players} upIsGood />} hint={db.playersHint} />
            {d.money && (
              <Tile label={db.newMembers} value={fmt(db.people, { n: formatNumber(d.money.newMembers) })} delta={<Delta value={d.money.change.newMembers} upIsGood />} hint={fmt(db.firstDeposits, { n: formatNumber(d.money.firstDeposits) })} />
            )}
          </dl>
        </section>
      )}

      {!d.game && d.money && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label={db.newMembers} value={fmt(db.people, { n: formatNumber(d.money.newMembers) })} delta={<Delta value={d.money.change.newMembers} upIsGood />} />
          <Tile label={db.firstDepositsTile} value={fmt(db.people, { n: formatNumber(d.money.firstDeposits) })} delta={<Delta value={d.money.change.firstDeposits} upIsGood />} />
        </dl>
      )}

      {d.chart && (
        <section aria-label={db.charts} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {d.game && d.range.bucket === "day" && (
            <ColumnChart title={fmt(db.turnoverChart, { bucket: bucketWord })} rows={d.chart.map((c) => ({ label: c.label, turnover: c.turnover ?? 0 }))} series={[{ key: "turnover", label: db.turnover, color: "viz-1" }]} />
          )}
          {d.game && d.range.bucket === "day" && (
            <ColumnChart title={fmt(db.ggrChart, { bucket: bucketWord })} rows={d.chart.map((c) => ({ label: c.label, ggr: c.ggr ?? 0 }))} series={[{ key: "ggr", label: db.ggrSeries, color: "viz-1" }]} diverging />
          )}
          {d.game && d.range.bucket === "hour" && <p className="self-center text-sm text-ink-3">{db.hourlyNote}</p>}
        </section>
      )}

      {d.costs && d.owed && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-ink">{db.costs}</h2>
            <SplitList
              totalLabel={db.total}
              parts={[
                { label: db.bonus, value: d.costs.bonus, color: "viz-1" },
                { label: db.cashback, value: d.costs.cashback, color: "viz-2" },
                { label: db.affiliate, value: d.costs.affiliate, color: "viz-3" },
                { label: db.prizes, value: d.costs.voucher + d.costs.prizes, color: "viz-4" },
              ]}
            />
            {d.costs.adjust !== 0 && (
              <p className="mt-3 text-xs text-ink-3">
                {fmt(db.adjustNote, { amount: `${d.costs.adjust > 0 ? "+" : d.costs.adjust < 0 ? "-" : ""}฿${formatBaht(Math.abs(d.costs.adjust), { decimals: "auto" })}` })}
              </p>
            )}
          </Card>
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-ink">{db.owed}</h2>
            <p className="text-3xl font-semibold text-ink">
              <Money satang={d.owed.balance + d.owed.cashback + d.owed.affiliate} decimals="auto" />
            </p>
            <p className="mt-1 text-sm text-ink-2">{fmt(db.owedNote, { n: formatNumber(d.owed.members) })}</p>
            <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3 text-sm">
              <div>
                <dt className="text-ink-3">{db.mainWallet}</dt>
                <dd className="font-medium">
                  <Money satang={d.owed.balance} decimals="auto" />
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">{db.cashback}</dt>
                <dd className="font-medium">
                  <Money satang={d.owed.cashback} decimals="auto" />
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">{db.affiliateWallet}</dt>
                <dd className="font-medium">
                  <Money satang={d.owed.affiliate} decimals="auto" />
                </dd>
              </div>
            </dl>
          </Card>
        </section>
      )}

      {d.players && (
        <section className="min-w-0">
          <SectionTitle action={<Link href={`/reports/players?${new URLSearchParams({ from: d.range.from, to: d.range.to })}`} className="text-sm font-semibold text-brand hover:underline">{db.fullReport}</Link>}>
            {db.topPlayers}
          </SectionTitle>
          <Table minWidth={520}>
            <thead>
              <tr>
                <Th>{db.member}</Th>
                <Th align="right">{db.turnover}</Th>
                <Th align="right">{db.memberResult}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.players.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-ink-3">
                    {db.noPlay}
                  </td>
                </tr>
              )}
              {d.players.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <Link href={`/members/${p.id}`} className="block font-medium hover:text-brand">
                      {p.name || "-"}
                      <span className="tnum block text-xs font-normal text-ink-3">{p.phone}</span>
                    </Link>
                  </Td>
                  <Td align="right">
                    <Money satang={p.bets} decimals="auto" />
                  </Td>
                  <Td align="right">
                    <Money satang={-p.houseWin} sign decimals="auto" className={p.houseWin > 0 ? "text-danger" : p.houseWin < 0 ? "text-success" : ""} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}

      <section aria-labelledby="health">
        <SectionTitle id="health">{db.health}</SectionTitle>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {d.health.map((h) => (
            <HealthItem key={h.id} check={h} state={db.state[h.state]} />
          ))}
        </ul>
      </section>
    </div>
  );
}

const baht = (satang: number) => `฿${formatBaht(satang, { decimals: "auto" })}`;
const signed = (satang: number) => `${satang < 0 ? "-" : ""}฿${formatBaht(Math.abs(satang), { decimals: "auto" })}`;

/** Money in, money out, what is left, how much came in by itself, and what waits for staff. */
function MoneyStrip({ d, t }: { d: DashboardData; t: Dict }) {
  const db = t.admin.dashboard;
  const fl = db.flow;
  if (!d.money) return null;
  const m = d.money;
  const c = d.channels;
  const avg = (p: { n: number; sum: number }) => (p.n > 0 ? Math.round(p.sum / p.n) : 0);
  const auto = c ? { n: c.qr.n + c.line.n, sum: c.qr.sum + c.line.sum } : null;
  const autoPct = c && c.qr.sum + c.line.sum + c.staff.sum > 0 ? sharePercents([auto!.sum, c.staff.sum])[0] : null;
  const q = d.queue;
  const waiting = (q?.deposits.n ?? 0) + (q?.withdrawals.n ?? 0) + (d.notices?.n ?? 0);
  return (
    <KpiStrip
      items={[
        {
          key: "deposits",
          label: db.deposits,
          swatch: "viz-1",
          value: baht(m.deposits.sum),
          delta: <Delta value={m.change.deposits} upIsGood />,
          sub: fmt(fl.avgEach, { n: formatNumber(m.deposits.n), avg: baht(avg(m.deposits)) }),
        },
        {
          key: "withdrawals",
          label: db.withdrawals,
          swatch: "viz-2",
          value: baht(m.withdrawals.sum),
          delta: <Delta value={m.change.withdrawals} upIsGood={null} />,
          sub: fmt(fl.avgEach, { n: formatNumber(m.withdrawals.n), avg: baht(avg(m.withdrawals)) }),
        },
        { key: "net", label: fl.net, value: signed(m.net), tone: m.net < 0 ? "danger" : undefined, sub: fl.netHint },
        {
          key: "auto",
          label: fl.auto,
          value: autoPct === null ? "-" : `${autoPct}%`,
          sub: auto ? fmt(fl.autoHint, { amount: baht(auto.sum), n: formatNumber(auto.n) }) : undefined,
        },
        {
          key: "waiting",
          label: fl.todo,
          value: formatNumber(waiting),
          tone: waiting > 0 ? "danger" : undefined,
          sub:
            waiting > 0
              ? fmt(fl.todoHint, { d: formatNumber(q?.deposits.n ?? 0), w: formatNumber(q?.withdrawals.n ?? 0), b: formatNumber(d.notices?.n ?? 0) })
              : fl.todoNone,
        },
      ]}
    />
  );
}

/** How deposits came in, what became of QR requests and gateway payouts, and how bank notices were matched. */
function FlowCards({ d, t }: { d: DashboardData; t: Dict }) {
  const fl = t.admin.dashboard.flow;
  const items = (n: string) => fmt(t.admin.dashboard.items, { n });
  const c = d.channels!;
  const g = d.gateway!;
  const pct = (parts: number[]) => sharePercents(parts)[0];
  const headline = (big: string, small: string) => (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-[1.75rem] leading-none font-semibold tracking-tight text-ink">{big}</span>
      <span className="text-sm text-ink-2">{small}</span>
    </p>
  );
  const requests = g.requests.paid.n + g.requests.waiting.n + g.requests.closed.n;
  const payouts = g.payouts.paid.n + g.payouts.out.n + g.payouts.failed.n;
  const deposits = c.qr.sum + c.line.sum + c.staff.sum;
  const notices = d.line ? d.line.auto.n + d.line.staff.n + d.line.review.n + d.line.closed.n : 0;
  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <ShareCard
        title={fl.channels}
        aside={fl.channelsAside}
        headline={headline(deposits > 0 ? `${pct([c.qr.sum + c.line.sum, c.staff.sum])}%` : "-", fl.channelsHeadline)}
        parts={[
          { key: "qr", label: fl.qr, color: "viz-1", ...c.qr },
          { key: "line", label: fl.line, color: "viz-3", ...c.line },
          { key: "staff", label: fl.staff, color: "viz-4", ...c.staff },
        ]}
        countLabel={fl.byCount}
        amountLabel={fl.byAmount}
        itemsWord={items}
      />
      <ShareCard
        title={fl.gateway}
        aside={fl.gatewayAside}
        headline={headline(requests > 0 ? `${pct([g.requests.paid.n, g.requests.waiting.n + g.requests.closed.n])}%` : "-", fmt(fl.gatewayHeadline, { n: formatNumber(requests) }))}
        parts={[
          { key: "paid", label: fl.paid, color: "viz-1", ...g.requests.paid },
          { key: "waiting", label: fl.waiting, color: "viz-4", ...g.requests.waiting },
          { key: "closed", label: fl.closed, color: "deemph", ...g.requests.closed },
        ]}
        countLabel={fl.byCount}
        amountLabel={fl.byAmount}
        itemsWord={items}
        amounts={false}
        footer={
          <div className="border-t border-line pt-3 text-sm">
            <p className="font-medium text-ink">{fl.payouts}</p>
            {payouts === 0 ? (
              <p className="mt-0.5 text-ink-3">{fl.payoutsNone}</p>
            ) : (
              <>
                <p className="mt-0.5 text-ink-2">
                  {fmt(fl.payoutsLine, { n: formatNumber(payouts), amount: baht(g.payouts.paid.sum), pct: pct([g.payouts.paid.n, g.payouts.out.n + g.payouts.failed.n]) })}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-3">
                  <span>{fmt(fl.payoutsFee, { amount: baht(g.payouts.fee) })}</span>
                  {g.payouts.out.n > 0 && <span>{fmt(fl.payoutsOut, { n: formatNumber(g.payouts.out.n) })}</span>}
                  {g.payouts.failed.n > 0 && <span className="text-danger">{fmt(fl.payoutsFailed, { n: formatNumber(g.payouts.failed.n) })}</span>}
                </p>
              </>
            )}
            <Link href="/payments" className="mt-2 inline-block text-xs font-semibold text-brand hover:underline">
              {fl.gatewayLink}
            </Link>
          </div>
        }
      />
      {d.line && (
        <ShareCard
          title={fl.matching}
          aside={fl.matchingAside}
          headline={headline(notices > 0 ? `${pct([d.line.auto.n, d.line.staff.n + d.line.review.n + d.line.closed.n])}%` : "-", fmt(fl.matchingHeadline, { n: formatNumber(notices) }))}
          parts={[
            { key: "auto", label: fl.matchAuto, color: "viz-3", ...d.line.auto },
            { key: "staff", label: fl.matchStaff, color: "viz-4", ...d.line.staff },
            { key: "review", label: fl.matchReview, color: "viz-1", ...d.line.review },
            { key: "closed", label: fl.matchClosed, color: "deemph", ...d.line.closed },
          ]}
          countLabel={fl.byCount}
          amountLabel={fl.byAmount}
          itemsWord={items}
          footer={
            <Link href="/bank-notices" className="text-xs font-semibold text-brand hover:underline">
              {fl.matchLink}
            </Link>
          }
        />
      )}
    </section>
  );
}

function Tile({ label, value, delta, trend, hint }: { label: string; value: React.ReactNode; delta?: React.ReactNode; trend?: number[]; hint?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 shadow-card">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 truncate text-xl font-semibold text-ink [font-variant-numeric:normal] [&_.tnum]:[font-variant-numeric:normal]">{value}</dd>
      {delta && <dd className="mt-1 empty:hidden">{delta}</dd>}
      {hint && <dd className="mt-0.5 text-xs text-ink-3">{hint}</dd>}
      {trend && (
        <dd className="mt-auto pt-2">
          <Sparkline values={trend} />
        </dd>
      )}
    </div>
  );
}

function ActionStrip({ d, t }: { d: DashboardData; t: Dict }) {
  const db = t.admin.dashboard;
  const money = (satang: number) => `฿${formatBaht(satang, { decimals: "auto" })}`;
  const items: React.ReactNode[] = [];
  if (d.queue && d.show.finance && (d.queue.deposits.n > 0 || d.queue.withdrawals.n > 0)) {
    items.push(
      <Link key="finance" href="/finance" className="flex items-center gap-3 rounded-card bg-gold-soft px-4 py-3 text-sm text-gold-ink hover:brightness-[0.98]">
        <Banknote className="size-5 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          {fmt(db.queue, { deposits: d.queue.deposits.n, depositSum: money(d.queue.deposits.sum), withdrawals: d.queue.withdrawals.n, withdrawSum: money(d.queue.withdrawals.sum) })}
        </span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>,
    );
  }
  if (d.queue && d.show.game && d.queue.openTransfers > 0) {
    items.push(
      <Link key="game" href="/games" className="flex items-center gap-3 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning hover:brightness-[0.98]">
        <Gamepad2 className="size-5 shrink-0" aria-hidden="true" />
        <span className="flex-1">{fmt(db.transfers, { n: d.queue.openTransfers })}</span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>,
    );
  }
  return items.length ? <div className="-mt-2 flex flex-col gap-2">{items}</div> : null;
}

const HEALTH_ICON = { good: CheckCircle2, warning: AlertTriangle, critical: XCircle } as const;
function HealthItem({ check, state }: { check: HealthCheck; state: string }) {
  const Icon = HEALTH_ICON[check.state];
  return (
    <li className="flex gap-3 rounded-card border border-line bg-surface p-3.5">
      <Icon className={cn("mt-0.5 size-5 shrink-0", check.state === "good" ? "text-success" : check.state === "warning" ? "text-warning" : "text-danger")} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">
          {check.label} <span className={cn("text-xs font-semibold", check.state === "good" ? "text-success" : check.state === "warning" ? "text-warning" : "text-danger")}>{state}</span>
        </p>
        <p className="mt-0.5 text-xs text-ink-2">{check.detail}</p>
      </div>
    </li>
  );
}
