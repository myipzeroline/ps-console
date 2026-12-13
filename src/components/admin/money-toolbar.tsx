import Link from "next/link";
import { Search } from "lucide-react";
import { PeriodFilter } from "@/components/admin/period-filter";
import { PerPage } from "@/components/admin/per-page";
import { keepParams, listQuery, PER_PAGE, type MoneyList } from "@/domain/money-lists";
import { formatNumber } from "@/i18n/format";
import { cn } from "@/lib/cn";

export type ViewChip<V extends string> = { id: V; label: string; count?: number };

/**
 * The tools above a money list: the period, the search box with the page size, then the views.
 * Plain links and GET forms (the page size alone needs script), so the list works before anything loads.
 * A view with work waiting carries its count; `note` explains what the open view shows.
 */
export function MoneyToolbar<V extends string>({
  basePath,
  filter,
  views,
  search,
  words,
  note,
}: {
  basePath: string;
  filter: MoneyList<V>;
  views: ViewChip<V>[];
  search: string;
  words: { search: string; clear: string; perPage: string; views: string };
  note?: string | null;
}) {
  const keep = keepParams(filter, "search");
  return (
    <div className="mb-4 flex flex-col gap-3">
      <PeriodFilter basePath={basePath} range={filter.range} extra={keepParams(filter, "period")} />
      {/* The search and the page size, then the views right above the list they filter. */}
      <div className="-mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <form method="get" action={basePath} role="search" className="flex min-w-0 flex-1 gap-2 sm:max-w-2xl">
          {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{search}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <input
              type="search"
              name="q"
              defaultValue={filter.search}
              maxLength={60}
              placeholder={search}
              className="h-10 w-full rounded-control border border-line-strong bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-3"
            />
          </label>
          <button type="submit" className="h-10 shrink-0 rounded-control bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/90">
            {words.search}
          </button>
          {filter.search && (
            <Link
              href={`${basePath}${listQuery(filter, { search: "" })}`}
              className="inline-flex h-10 shrink-0 items-center rounded-control px-2.5 text-sm text-brand hover:bg-brand-soft"
            >
              {words.clear}
            </Link>
          )}
        </form>
        <div className="sm:ml-auto">
          <PerPage
            label={words.perPage}
            value={filter.per}
            options={PER_PAGE.map((n) => ({ value: n, href: `${basePath}${listQuery(filter, { per: n })}` }))}
          />
        </div>
      </div>
      <nav aria-label={words.views} className="no-scrollbar -mx-1 flex max-w-full min-w-0 gap-1.5 overflow-x-auto px-1">
        {views.map((v) => {
          const on = filter.view === v.id;
          return (
            <Link
              key={v.id}
              href={`${basePath}${listQuery(filter, { view: v.id })}`}
              aria-current={on ? "true" : undefined}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
                on ? "bg-ink text-white" : "border border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              {v.label}
              {v.count ? (
                <span className={cn("tnum rounded-full px-1.5 text-xs font-semibold", on ? "bg-white/20 text-white" : "bg-gold text-ink")}>
                  {formatNumber(v.count)}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      {note && <p className="text-sm text-ink-3">{note}</p>}
    </div>
  );
}
