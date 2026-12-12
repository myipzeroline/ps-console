import Link from "next/link";
import { Suspense } from "react";
import { AddGateway, CopyLink, GatewayLogoTools, GatewayTools } from "@/components/admin/payment-gateways";
import { FlowChart } from "@/components/admin/flow-chart";
import { KpiStrip } from "@/components/admin/kpi-strip";
import { PeriodFilter } from "@/components/admin/period-filter";
import { CardEmpty, DashCard, Headline, Outcomes } from "@/components/admin/outcome-cards";
import { formatBaht } from "@/core/rules/money";
import { shareLabel, sharePercents } from "@/domain/flow";
import { Table, Td, Th } from "@/components/admin/ui";
import { Badge, Card, Money, PageHeader, SectionTitle, Skeleton, type BadgeTone } from "@/components/ui/primitives";
import { fmt, formatDateTime, formatNumber } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getPaymentsPage, getPaymentsStats, type GatewayView } from "@/server/data/payments";

export const generateMetadata = () => titled((t) => t.admin.content.payments.title);

export default async function PaymentsPage({ searchParams }: PageProps<"/[lang]/payments">) {
  const p = (await getI18n()).t.admin.content.payments;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <div className="flex flex-col gap-10">
        <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
          <Overview searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const baht = (satang: number) => `฿${formatBaht(satang, { decimals: "auto" })}`;

/** The period's QR deposits and gateway payouts: headline figures, the flow over time, what became of them, per gateway. */
async function Overview({ searchParams }: Pick<PageProps<"/[lang]/payments">, "searchParams">) {
  const sp = await searchParams;
  const [s, { t }] = await Promise.all([getPaymentsStats({ period: one(sp.period), from: one(sp.from), to: one(sp.to) }), getI18n()]);
  const p = t.admin.content.payments.stats;
  const db = t.admin.dashboard;
  const fl = db.flow;
  const r = s.requests;
  const o = s.payouts;
  const closed = r.expired.n + r.cancelled.n;
  const requests = r.paid.n + r.waiting.n + closed;
  const payouts = o.paid.n + o.out.n + o.failed.n;
  const rate = (a: number, rest: number) => (a + rest > 0 ? `${sharePercents([a, rest])[0]}%` : "-");
  return (
    <section aria-labelledby="pay-overview" className="flex flex-col gap-5">
      <h2 id="pay-overview" className="text-lg font-semibold text-ink">
        {p.title}
      </h2>
      <PeriodFilter basePath="/payments" range={s.range} />
      <KpiStrip
        items={[
          { key: "qr", label: p.qr, swatch: "viz-1", value: baht(r.paid.sum), sub: fmt(p.qrHint, { n: formatNumber(r.paid.n), avg: baht(r.paid.n ? Math.round(r.paid.sum / r.paid.n) : 0) }) },
          { key: "rate", label: p.conversion, value: rate(r.paid.n, r.waiting.n + closed), sub: fmt(p.conversionHint, { paid: formatNumber(r.paid.n), n: formatNumber(requests) }) },
          { key: "payouts", label: p.payouts, swatch: "viz-2", value: baht(o.paid.sum), sub: fmt(p.payoutsHint, { n: formatNumber(payouts), pct: rate(o.paid.n, o.out.n + o.failed.n) }) },
          { key: "fees", label: p.fees, value: baht(o.fee), sub: p.feesHint },
          {
            key: "open",
            label: p.open,
            value: formatNumber(r.waiting.n + o.out.n),
            tone: o.failed.n > 0 ? "danger" : undefined,
            sub: fmt(p.openHint, { a: formatNumber(r.waiting.n), b: formatNumber(o.out.n) }),
          },
        ]}
      />
      <FlowChart
        title={fmt(fl.unit, { when: s.range.bucket === "hour" ? db.hourly : db.daily })}
        points={s.flow}
        series={[
          { key: "deposits", label: p.qrSeries, color: "viz-1", area: true, total: s.flow.reduce((a, x) => a + x.deposits, 0) },
          { key: "withdrawals", label: p.payoutSeries, color: "viz-2", total: s.flow.reduce((a, x) => a + x.withdrawals, 0) },
        ]}
        avgLabel={fl.avg7}
        showAverages={false}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DashCard title={p.requestsTitle} aside={p.requestsAside}>
          {requests === 0 ? (
            <CardEmpty title={fl.gatewayNone} />
          ) : (
            <>
              <Headline value={shareLabel(r.paid.n, requests)} caption={fmt(fl.gatewayHeadline, { n: formatNumber(requests) })} />
              <Outcomes
                label={fl.byCount}
                parts={[
                  { key: "paid", label: fl.paid, color: "viz-1", value: r.paid.n, figure: formatNumber(r.paid.n), sub: baht(r.paid.sum) },
                  { key: "waiting", label: fl.waiting, color: "viz-2", value: r.waiting.n, figure: formatNumber(r.waiting.n), sub: baht(r.waiting.sum) },
                  { key: "expired", label: fl.expired, color: "viz-3", value: r.expired.n, figure: formatNumber(r.expired.n), sub: baht(r.expired.sum) },
                  { key: "cancelled", label: fl.cancelled, color: "viz-4", value: r.cancelled.n, figure: formatNumber(r.cancelled.n), sub: baht(r.cancelled.sum) },
                ]}
              />
            </>
          )}
        </DashCard>
        <DashCard title={p.payoutsTitle} aside={p.payoutsAside} footer={payouts > 0 ? <span className="tnum">{fmt(fl.payoutsFee, { amount: baht(o.fee) })}</span> : undefined}>
          {payouts === 0 ? (
            <CardEmpty title={p.payoutsNone} />
          ) : (
            <>
              <Headline value={shareLabel(o.paid.n, payouts)} caption={fmt(p.payoutsHint, { n: formatNumber(payouts), pct: rate(o.paid.n, o.out.n + o.failed.n) })} />
              <Outcomes
                label={fl.byCount}
                parts={[
                  { key: "paid", label: fl.paid, color: "viz-2", value: o.paid.n, figure: formatNumber(o.paid.n), sub: baht(o.paid.sum) },
                  { key: "out", label: p.outLabel, color: "viz-1", value: o.out.n, figure: formatNumber(o.out.n), sub: baht(o.out.sum) },
                  { key: "failed", label: p.failedLabel, color: "deemph", value: o.failed.n, figure: formatNumber(o.failed.n), sub: baht(o.failed.sum) },
                ]}
              />
            </>
          )}
        </DashCard>
      </div>
      {s.gateways.length > 1 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">{p.byGateway}</h3>
          <Table minWidth={640}>
            <thead>
              <tr>
                <Th>{p.colGateway}</Th>
                <Th align="right">{p.colRequests}</Th>
                <Th align="right">{p.colPaid}</Th>
                <Th align="right">{p.colDeposits}</Th>
                <Th align="right">{p.colPayouts}</Th>
                <Th align="right">{p.colFees}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {s.gateways.map((g) => {
                const shut = g.requests.expired.n + g.requests.cancelled.n;
                const n = g.requests.paid.n + g.requests.waiting.n + shut;
                return (
                  <tr key={g.id}>
                    <Td>
                      <span className="flex items-center gap-2 font-medium">
                        {g.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={g.logo} alt="" width={20} height={20} className="size-5 object-contain" />
                        ) : null}
                        {g.name}
                        {g.sandbox && <Badge tone="warning">{p.sandbox}</Badge>}
                      </span>
                    </Td>
                    <Td align="right">{formatNumber(n)}</Td>
                    <Td align="right">
                      {formatNumber(g.requests.paid.n)} <span className="text-ink-3">· {rate(g.requests.paid.n, g.requests.waiting.n + shut)}</span>
                    </Td>
                    <Td align="right">{baht(g.requests.paid.sum)}</Td>
                    <Td align="right">
                      {formatNumber(g.payouts.paid.n)} <span className="text-ink-3">· {baht(g.payouts.paid.sum)}</span>
                    </Td>
                    <Td align="right">{baht(g.payouts.fee)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
    </section>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = { awaiting: "brand", pending: "warning", approved: "success", rejected: "danger", expired: "neutral" };

async function Body() {
  const [data, { lang, t }] = await Promise.all([getPaymentsPage(), getI18n()]);
  const p = t.admin.content.payments;
  const baht = (satang: number) => (satang / 100).toLocaleString("en-US");
  const statuses = p.statuses as Record<string, string>;

  const lastCheck = (g: GatewayView) => {
    if (!g.check || g.checkedAt === null) return <span className="text-ink-3">{p.neverTested}</span>;
    const when = fmt(p.testedAt, { time: formatDateTime(g.checkedAt, lang) });
    if (!g.check.ok) {
      return (
        <span className="text-danger">
          {fmt(p.testFail, { error: g.check.code })}
          <span className="block text-xs text-ink-3">{when}</span>
        </span>
      );
    }
    return (
      <span className="text-success">
        {fmt(p.testOk, { org: g.check.org || "-" })}
        {g.check.min !== null && g.check.max !== null && (
          <span className="block text-xs text-ink-2">{fmt(p.testLimits, { min: baht(g.check.min), max: baht(g.check.max) })}</span>
        )}
        <span className="block text-xs text-ink-3">{when}</span>
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-8">
      {!data.secretReady && <Card className="p-4 text-sm font-medium text-danger">{p.noSecretKey}</Card>}
      <Card className="p-4 text-sm leading-relaxed text-ink-2">
        <p className="mb-1.5 font-semibold text-ink">{p.setupTitle}</p>
        <ol className="list-decimal space-y-0.5 pl-5">
          <li>{p.setup1}</li>
          <li>{p.setup2}</li>
          <li>{p.setup3}</li>
          <li>{p.setup4}</li>
        </ol>
      </Card>
      {data.can.manage && data.secretReady && <AddGateway providers={data.providers} />}

      <section aria-labelledby="gateways">
        <SectionTitle id="gateways">{p.list}</SectionTitle>
        {data.gateways.length === 0 ? (
          <Card className="px-4 py-6 text-center text-sm text-ink-3">{p.none}</Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {data.gateways.map((g) => (
              <Card key={g.id} className="flex flex-col gap-4 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                  {g.logoSrc && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.logoSrc} alt="" width={44} height={44} className="size-11 shrink-0 rounded-control object-contain" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {g.name}
                      <Badge tone={g.mode === "live" ? "success" : "warning"} className="ml-2">
                        {p.modes[g.mode]}
                      </Badge>
                      <Badge tone={g.active ? "brand" : "neutral"} className="ml-1.5">
                        {g.active ? p.on : p.off}
                      </Badge>
                    </p>
                    <p className="text-sm text-ink-3">{g.providerLabel}</p>
                  </div>
                  </div>
                  <div className="text-right text-xs text-ink-3">
                    <p>{p.limits}</p>
                    <p className="tnum text-sm text-ink-2">
                      {(g.minBaht || g.defaultMinBaht).toLocaleString("en-US")} – {(g.maxBaht || g.defaultMaxBaht).toLocaleString("en-US")}
                    </p>
                    {g.minBaht === 0 && g.maxBaht === 0 && <p>{p.noLimit}</p>}
                  </div>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-ink-3">{p.apiKey}</dt>
                  <dd className="font-mono text-xs leading-5">{g.keyHint ?? <span className="font-sans text-danger">{p.noKey}</span>}</dd>
                  <dt className="text-ink-3">{p.apiSecret}</dt>
                  <dd>{g.hasSecret ? p.secretStored : <span className="text-danger">{p.noKey}</span>}</dd>
                  {g.mode === "sandbox" && (
                    <>
                      <dt className="text-ink-3">{p.testers}</dt>
                      <dd className="tnum">{g.testers || "-"}</dd>
                    </>
                  )}
                  <dt className="text-ink-3">{p.lastCheck}</dt>
                  <dd>{lastCheck(g)}</dd>
                </dl>
                {g.callback && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold text-ink-2">{p.callbacks}</p>
                    {!data.site && <p className="text-xs text-warning">{p.noSiteUrl}</p>}
                    {data.site && !data.https && <p className="text-xs text-warning">{p.notHttps}</p>}
                    <CopyLink label={p.payinUrl} value={g.callback.payin} />
                    <CopyLink label={p.payoutUrl} value={g.callback.payout} />
                  </div>
                )}
                {data.can.manage && <GatewayLogoTools gateway={g} />}
                {data.can.manage && <GatewayTools gateway={g} providers={data.providers} />}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="recent">
        <SectionTitle id="recent">{p.recent}</SectionTitle>
        <Table minWidth={720}>
          <thead>
            <tr>
              <Th>{p.colTime}</Th>
              <Th>{p.colMember}</Th>
              <Th>{p.colGateway}</Th>
              <Th align="right">{p.colAmount}</Th>
              <Th align="right">{p.colStatus}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.recent.map((d) => {
              // Money the gateway took back after the member was credited, or a payment that did not credit: staff look.
              const flag =
                d.status === "approved" && (d.gatewayStatus === "refunded" || d.gatewayStatus === "rejected")
                  ? p.flagRefunded
                  : d.gatewayStatus === "success" && d.status !== "approved"
                    ? p.flagHeld
                    : null;
              return (
                <tr key={d.id}>
                  <Td className="whitespace-nowrap">{formatDateTime(d.createdAt, lang)}</Td>
                  <Td>
                    <Link href={`/members/${d.userId}`} className="font-medium hover:text-brand">
                      {d.member || d.phone || "-"}
                    </Link>
                    <span className="tnum block text-xs text-ink-3">{d.phone}</span>
                  </Td>
                  <Td>
                    {d.gatewayLogo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={d.gatewayLogo} alt="" width={20} height={20} className="mr-1.5 inline-block size-5 object-contain align-[-4px]" />
                    )}
                    {d.gatewayName ?? "-"}
                    {d.sandbox && (
                      <Badge tone="warning" className="ml-1.5">
                        {p.sandbox}
                      </Badge>
                    )}
                    <span className="block text-xs text-ink-3">{d.gatewayStatus ?? "-"}</span>
                  </Td>
                  <Td align="right">
                    <Money satang={d.amount} className="font-semibold" />
                  </Td>
                  <Td align="right">
                    <Badge tone={STATUS_TONE[d.status] ?? "neutral"}>{statuses[d.status] ?? d.status}</Badge>
                    {flag && <span className="mt-1 block max-w-60 text-xs text-danger">{flag}</span>}
                  </Td>
                </tr>
              );
            })}
            {data.recent.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-ink-3">
                  {p.noRecent}
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
