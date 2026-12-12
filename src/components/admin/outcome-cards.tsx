import type { ReactNode } from "react";
import { shareLabel } from "@/domain/flow";
import { cn } from "@/lib/cn";
import { FILL, SegBar, type SharePart } from "./share-bars";

/*
 * The dashboard's figure cards, laid out like a payments console: a title with the English name staff
 * know the figure by, one headline share, a thin segmented bar, and a two-column list of the parts.
 * Cards fill their grid cell, so the cards of a row are the same height.
 */

export function DashCard({ title, en, aside, footer, children }: { title: string; en?: string; aside?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    // A container: the lists inside choose one or two columns by the card's width, not the screen's.
    <section className="@container flex h-full min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-ink">
          {title}
          {en && en !== title && <span className="ml-1.5 font-normal text-ink-2">{en}</span>}
        </h2>
        {aside && <span className="text-xs text-ink-3">{aside}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-ink-2">{footer}</div>}
    </section>
  );
}

/** Nothing in the range yet, said in the middle of the card so it keeps the row's height. */
export function CardEmpty({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 py-6 text-center">
      <p className="text-sm font-medium text-ink-2">{title}</p>
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

/** "69%  ชำระแล้วจาก 5,955 คำขอ" */
export function Headline({ value, caption }: { value: string; caption: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <span className="tnum text-[1.75rem] leading-none font-bold tracking-tight text-ink">{value}</span>
      <span className="text-sm text-ink-2">{caption}</span>
    </p>
  );
}

/** One part of a whole: its figure as shown ("4,117", "฿12,500") and an optional line under its name. */
export type Outcome = Pick<SharePart, "key" | "label" | "color"> & { value: number; figure: string; sub?: string };

/** One whole split into its parts: a thin bar, then each part with its figure and share, two to a row (one for long names or wide figures). */
export function Outcomes({ parts, label, columns = 2 }: { parts: Outcome[]; label: string; columns?: 1 | 2 }) {
  const values = parts.map((p) => p.value);
  const total = values.reduce((a, v) => a + v, 0);
  return (
    <div className="flex flex-col gap-4">
      <SegBar values={values} parts={parts} label={label} className="h-3" />
      <ul className={cn("grid grid-cols-1 gap-x-8 gap-y-2.5 text-sm", columns === 2 && "@min-[25rem]:grid-cols-2")}>
        {parts.map((p, i) => (
          <li key={p.key} className="flex min-w-0 items-start gap-2.5">
            <span className={cn("mt-[5px] size-2.5 shrink-0 rounded-[3px]", FILL[p.color])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-ink-2">{p.label}</span>
                <span className="tnum shrink-0 font-semibold text-ink">{p.figure}</span>
                <span className="tnum w-10 shrink-0 text-right text-ink-3">{shareLabel(values[i], total)}</span>
              </p>
              {p.sub && <p className="tnum text-xs text-ink-3">{p.sub}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const MATCH_COLORS = { yes: "viz-1", no: "viz-2" } as const;

/**
 * Matched against not: a bar by count and one by amount with the two shares at its ends, then the two
 * sides with their counts and money.
 */
export function MatchShare({
  rows,
  matched,
  unmatched,
}: {
  rows: { label: string; yes: number; no: number }[];
  matched: { label: string; count: string; amount: string };
  unmatched: { label: string; count: string; amount: string };
}) {
  const parts = [
    { key: "yes", label: matched.label, color: MATCH_COLORS.yes },
    { key: "no", label: unmatched.label, color: MATCH_COLORS.no },
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      {rows.map((r) => {
        const total = r.yes + r.no;
        return (
          <div key={r.label} className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem] items-center gap-x-3 gap-y-1.5">
            <p className="col-span-3 text-xs text-ink-2">{r.label}</p>
            <span className="tnum text-sm font-semibold text-ink">{shareLabel(r.yes, total)}</span>
            <SegBar values={[r.yes, r.no]} parts={[...parts]} label={r.label} className="h-3" />
            <span className="tnum text-right text-sm font-semibold text-ink">{shareLabel(r.no, total)}</span>
          </div>
        );
      })}
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {[
          { ...matched, color: MATCH_COLORS.yes },
          { ...unmatched, color: MATCH_COLORS.no },
        ].map((side) => (
          <li key={side.label} className="flex min-w-0 items-baseline gap-2">
            <span className={cn("size-2.5 shrink-0 translate-y-px rounded-[3px]", FILL[side.color])} aria-hidden="true" />
            <span className="text-ink-2">{side.label}</span>
            <span className="tnum font-semibold text-ink">{side.count}</span>
            <span className="tnum text-ink-3">{side.amount}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
