import Link from "next/link";
import { CardEmpty, DashCard, Headline, MatchShare, Outcomes } from "@/components/admin/outcome-cards";
import { formatBaht } from "@/core/rules/money";
import { shareLabel } from "@/domain/flow";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatNumber } from "@/i18n/format";
import { cn } from "@/lib/cn";
import type { DashboardData } from "@/server/data/dashboard";

const baht = (satang: number) => `฿${formatBaht(satang, { decimals: "auto" })}`;

/** "4 นาที", "1 ชม. 5 นาที" */
function duration(ms: number, fl: Dict["admin"]["dashboard"]["flow"]) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 60 ? fmt(fl.durMin, { n: minutes }) : fmt(fl.durHour, { h: Math.floor(minutes / 60), m: minutes % 60 });
}

/**
 * Where the money moved, as three equal cards: how deposits came in, how much of the money the banks
 * reported was matched, and what became of withdrawals (QR requests and gateway payouts have their own
 * Payment Gateway section). Each card keeps its English name beside the title, the way the figure is known.
 */
export function FlowGrid({ d, t, lang }: { d: DashboardData; t: Dict; lang: Locale }) {
  const db = t.admin.dashboard;
  const fl = db.flow;
  const items = (n: number) => fmt(db.items, { n: formatNumber(n) });
  const en = (name: string) => (lang === "en" ? undefined : name);
  const link = "font-semibold text-brand hover:underline";
  const c = d.channels!;
  const w = d.withdrawals!;
  const line = d.line;
  const deposits = c.qr.sum + c.line.sum + c.staff.sum;
  const outs = w.paid.n + w.waiting.n + w.rejected.n;
  const yes = line ? { n: line.auto.n + line.staff.n, sum: line.auto.sum + line.staff.sum } : null;
  const no = line ? { n: line.review.n + line.closed.n, sum: line.review.sum + line.closed.sum } : null;
  return (
    // Three across on wide screens; on two columns the last card takes the whole row.
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:[&>*:last-child]:col-span-2 xl:grid-cols-3 xl:[&>*:last-child]:col-span-1">
      <DashCard
        title={fl.channels}
        en={en("Deposits")}
        aside={fl.channelsAside}
        footer={deposits > 0 ? <span className="tnum">{fmt(fl.channelsTotal, { amount: baht(deposits), n: formatNumber(c.qr.n + c.line.n + c.staff.n) })}</span> : undefined}
      >
        {deposits === 0 ? (
          <CardEmpty title={fl.channelsNone} />
        ) : (
          <>
            <Headline value={shareLabel(c.qr.sum + c.line.sum, deposits)} caption={fl.channelsHeadline} />
            <Outcomes
              label={fl.byAmount}
              columns={1}
              parts={[
                { key: "qr", label: fl.qr, color: "viz-1", value: c.qr.sum, figure: baht(c.qr.sum), sub: items(c.qr.n) },
                { key: "line", label: fl.line, color: "viz-3", value: c.line.sum, figure: baht(c.line.sum), sub: items(c.line.n) },
                { key: "staff", label: fl.staff, color: "viz-4", value: c.staff.sum, figure: baht(c.staff.sum), sub: items(c.staff.n) },
              ]}
            />
          </>
        )}
      </DashCard>

      <DashCard
        title={fl.match}
        en={en("Match rate")}
        aside={fl.matchingAside}
        footer={
          line ? (
            <>
              <span className="tnum">{fmt(fl.matchHow, { auto: formatNumber(line.auto.n), staff: formatNumber(line.staff.n), review: formatNumber(line.review.n) })}</span>
              <Link href="/deposits?view=unmatched" className={cn(link, "ml-auto")}>
                {fl.matchLink}
              </Link>
            </>
          ) : undefined
        }
      >
        {!line || !yes || !no ? (
          <CardEmpty
            title={fl.matchSetup}
            hint={
              <Link href="/banks" className={link}>
                {fl.matchSetupLink}
              </Link>
            }
          />
        ) : yes.n + no.n === 0 ? (
          <CardEmpty title={fl.matchNone} />
        ) : (
          <MatchShare
            rows={[
              { label: fl.byCount, yes: yes.n, no: no.n },
              { label: fl.byAmount, yes: yes.sum, no: no.sum },
            ]}
            matched={{ label: fl.matched, count: items(yes.n), amount: baht(yes.sum) }}
            unmatched={{ label: fl.unmatched, count: items(no.n), amount: baht(no.sum) }}
          />
        )}
      </DashCard>

      <DashCard
        title={db.withdrawals}
        en={en("Withdrawals")}
        aside={fl.outsAside}
        footer={
          w.payMs !== null || w.gateway.n > 0 ? (
            <>
              {w.payMs !== null && <span>{fmt(fl.payAvg, { time: duration(w.payMs, fl) })}</span>}
              {w.gateway.n > 0 && <span className="tnum">{fmt(fl.payoutsVia, { n: formatNumber(w.gateway.n), amount: baht(w.gateway.fee) })}</span>}
            </>
          ) : undefined
        }
      >
        {outs === 0 ? (
          <CardEmpty title={fl.outsNone} />
        ) : (
          <>
            <Headline value={shareLabel(w.paid.n, outs)} caption={fmt(fl.outsHeadline, { n: formatNumber(outs) })} />
            <Outcomes
              label={fl.byCount}
              parts={[
                { key: "paid", label: fl.outPaid, color: "viz-1", value: w.paid.n, figure: formatNumber(w.paid.n), sub: baht(w.paid.sum) },
                { key: "waiting", label: fl.outWaiting, color: "viz-2", value: w.waiting.n, figure: formatNumber(w.waiting.n), sub: baht(w.waiting.sum) },
                { key: "rejected", label: fl.outRejected, color: "deemph", value: w.rejected.n, figure: formatNumber(w.rejected.n), sub: baht(w.rejected.sum) },
              ]}
            />
          </>
        )}
      </DashCard>
    </div>
  );
}
