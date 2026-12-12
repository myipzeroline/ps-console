import type { ReactNode } from "react";
import { formatBaht } from "@/core/rules/money";
import { sharePercents } from "@/domain/flow";
import { formatNumber } from "@/i18n/format";
import { cn } from "@/lib/cn";

/** One part of a whole: its name, colour (a chart slot, or the de-emphasis grey), count and satang. */
export type SharePart = { key: string; label: string; color: "viz-1" | "viz-2" | "viz-3" | "viz-4" | "deemph"; n: number; sum: number };

const FILL: Record<SharePart["color"], string> = {
  "viz-1": "bg-viz-1",
  "viz-2": "bg-viz-2",
  "viz-3": "bg-viz-3",
  "viz-4": "bg-viz-4",
  deemph: "bg-viz-deemph",
};

/** A thin segmented bar: one whole split into parts, 2px surface gaps, no text on it (the list beside it carries the figures). */
function Bar({ values, parts, label }: { values: number[]; parts: SharePart[]; label: string }) {
  const pct = sharePercents(values);
  return (
    <div
      role="img"
      aria-label={`${label}: ${parts.map((p, i) => `${p.label} ${pct[i]}%`).join(", ")}`}
      className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full"
    >
      {values.every((v) => v === 0) ? (
        <span className="h-full w-full bg-panel" />
      ) : (
        parts.map((p, i) =>
          values[i] > 0 ? (
            <span
              key={p.key}
              className={cn("h-full min-w-[3px] first:rounded-l-full last:rounded-r-full", FILL[p.color])}
              style={{ flexGrow: values[i], flexBasis: 0 }}
            />
          ) : null,
        )
      )}
    </div>
  );
}

/**
 * A card that splits one whole: a headline, a thin bar by count and one by amount, then each part with its
 * swatch, count, share of the count and amount (the bars carry no text: the list does).
 */
export function ShareCard({
  title,
  aside,
  headline,
  parts,
  countLabel,
  amountLabel,
  itemsWord,
  footer,
  amounts = true,
}: {
  title: ReactNode;
  aside?: ReactNode;
  headline?: ReactNode;
  parts: SharePart[];
  countLabel: string;
  amountLabel: string;
  /** "{n} รายการ" */
  itemsWord: (n: string) => string;
  footer?: ReactNode;
  /** a bar by amount as well as by count */
  amounts?: boolean;
}) {
  const counts = parts.map((p) => p.n);
  const sums = parts.map((p) => p.sum);
  const countPct = sharePercents(counts);
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold text-ink">{title}</h2>
        {aside && <span className="text-xs text-ink-3">{aside}</span>}
      </div>
      {headline}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-ink-2">{countLabel}</p>
          <Bar values={counts} parts={parts} label={countLabel} />
        </div>
        {amounts && (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-ink-2">{amountLabel}</p>
            <Bar values={sums} parts={parts} label={amountLabel} />
          </div>
        )}
      </div>
      {/* One part a row: name, count and share; its amount under the name, so narrow cards keep the name whole */}
      <ul className="flex flex-col gap-2 text-sm">
        {parts.map((p, i) => (
          <li key={p.key} className="flex min-w-0 items-start gap-2.5">
            <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-[3px]", FILL[p.color])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-ink-2">{p.label}</span>
                <span className="tnum shrink-0 font-semibold text-ink">{itemsWord(formatNumber(p.n))}</span>
                <span className="tnum w-9 shrink-0 text-right text-ink-3">{countPct[i]}%</span>
              </p>
              {amounts && <p className="tnum text-xs text-ink-3">฿{formatBaht(p.sum, { decimals: "auto" })}</p>}
            </div>
          </li>
        ))}
      </ul>
      {footer}
    </section>
  );
}
