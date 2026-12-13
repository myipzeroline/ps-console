import { LiveRefresh } from "@/components/admin/live-refresh";
import { PeriodFilter } from "@/components/admin/period-filter";
import { rangeLabel, type DateRange } from "@/domain/periods";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDate } from "@/i18n/format";

/** A dashboard's period: the preset and custom ranges, live updating, and the dates covered in words. */
export function DashboardPeriod({ basePath, range, lang, t }: { basePath: string; range: DateRange; lang: Locale; t: Dict }) {
  const per = t.admin.shell.period;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* May shrink below its chips' width: on a phone the presets scroll sideways instead of widening the page. */}
        <div className="min-w-0 max-w-full">
          <PeriodFilter basePath={basePath} range={range} />
        </div>
        <LiveRefresh label={t.admin.dashboard.flow.live} />
      </div>
      <p className="text-sm text-ink-2">
        {rangeLabel(range, per)} ·{" "}
        {range.from === range.to ? formatDate(range.startMs, lang, "long") : fmt(per.range, { from: formatDate(range.startMs, lang), to: formatDate(range.endMs - 1, lang) })}
      </p>
    </div>
  );
}
