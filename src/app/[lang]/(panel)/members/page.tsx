import { Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { MemberTable } from "@/components/admin/member-table";
import { PageNumbers } from "@/components/admin/page-numbers";
import { PageHeader, Skeleton, TabLinks } from "@/components/ui/primitives";
import { MEMBER_PAGE_SIZES, MEMBER_STATUSES, memberListHref, parseMemberList, type MemberListView } from "@/domain/member-list";
import { fmt } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { cn } from "@/lib/cn";
import { getMembers } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.people.members.title);

export default async function AdminMembersPage({ searchParams }: PageProps<"/[lang]/members">) {
  const m = (await getI18n()).t.admin.people.members;
  return (
    <>
      <PageHeader title={m.title} description={m.description} />
      <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
        <MembersBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function MembersBody({ searchParams }: Pick<PageProps<"/[lang]/members">, "searchParams">) {
  const asked = parseMemberList(await searchParams);
  const [data, { lang, t }] = await Promise.all([getMembers(asked), getI18n()]);
  const mm = t.admin.people.members;
  const view: MemberListView = { ...asked, page: data.page };
  const statusLabel = { all: mm.all, active: mm.active, suspended: mm.suspended, closed: mm.closed };
  return (
    <>
      <form method="get" action="" className="mb-4 flex gap-2">
        {view.status !== "all" && <input type="hidden" name="status" value={view.status} />}
        {view.sort !== "joined" && <input type="hidden" name="sort" value={view.sort} />}
        {view.limit !== MEMBER_PAGE_SIZES[0] && <input type="hidden" name="limit" value={view.limit} />}
        <label className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <input
            key={view.q}
            name="q"
            defaultValue={view.q}
            placeholder={mm.search}
            aria-label={mm.search}
            className="h-11 w-full rounded-control border border-line-strong bg-surface pr-3 pl-9"
          />
        </label>
        <button type="submit" className="h-11 shrink-0 rounded-control bg-ink px-4 text-sm font-semibold text-white">
          {mm.searchButton}
        </button>
      </form>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <TabLinks
          label={mm.status}
          items={MEMBER_STATUSES.map((status) => ({
            href: memberListHref(view, { status }),
            label: statusLabel[status],
            active: view.status === status,
            count: data.counts[status],
          }))}
        />
        <p className="tnum text-sm text-ink-3">{fmt(mm.found, { n: data.total.toLocaleString("en-US") })}</p>
      </div>
      <MemberTable members={data.members} view={view} lang={lang} t={t} />
      <div className="mt-4 flex flex-col items-center gap-3 text-sm lg:flex-row lg:justify-between">
        <p className="tnum text-ink-3">
          {fmt(mm.range, { from: data.members[0]?.no ?? 0, to: data.members.at(-1)?.no ?? 0, n: data.total.toLocaleString("en-US") })}
        </p>
        <PageNumbers
          page={data.page}
          pages={data.pages}
          href={(page) => memberListHref(view, { page })}
          words={{ label: mm.pages, newer: mm.prev, older: mm.next, page: mm.pageN }}
        />
        <nav aria-label={mm.perPage} className="flex items-center gap-1">
          <span className="mr-1 text-ink-3">{mm.perPage}</span>
          {MEMBER_PAGE_SIZES.toSorted((a, b) => a - b).map((limit) => (
            <Link
              key={limit}
              href={memberListHref(view, { limit })}
              aria-current={view.limit === limit ? "true" : undefined}
              className={cn(
                "tnum inline-flex h-9 min-w-9 items-center justify-center rounded-control px-2.5 font-medium",
                view.limit === limit ? "bg-ink text-white" : "text-ink-2 hover:bg-panel",
              )}
            >
              {limit}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
