import { sharePercents } from "@/domain/flow";
import { cn } from "@/lib/cn";

/** One part of a whole: its name, colour (a chart slot, or the de-emphasis grey), count and satang. */
export type SharePart = { key: string; label: string; color: "viz-1" | "viz-2" | "viz-3" | "viz-4" | "deemph"; n: number; sum: number };

export const FILL: Record<SharePart["color"], string> = {
  "viz-1": "bg-viz-1",
  "viz-2": "bg-viz-2",
  "viz-3": "bg-viz-3",
  "viz-4": "bg-viz-4",
  deemph: "bg-viz-deemph",
};

/** A thin segmented bar: one whole split into parts, 2px surface gaps, no text on it (the list beside it carries the figures). */
export function SegBar({ values, parts, label, className }: { values: number[]; parts: Pick<SharePart, "key" | "label" | "color">[]; label: string; className?: string }) {
  const pct = sharePercents(values);
  return (
    <div
      role="img"
      aria-label={`${label}: ${parts.map((p, i) => `${p.label} ${pct[i]}%`).join(", ")}`}
      className={cn("flex h-2 w-full gap-[2px] overflow-hidden rounded-full", className)}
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
