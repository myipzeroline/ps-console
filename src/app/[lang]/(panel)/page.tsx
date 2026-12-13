import { Suspense } from "react";
import { OverviewView } from "@/components/admin/overview-view";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getOverview } from "@/server/data/overview";

export const generateMetadata = () => titled((t) => t.admin.dashboard.overview.title);

/** The back office's home page, where signing in lands: everything important on one page. */
export default async function OverviewPage({ searchParams }: PageProps<"/[lang]">) {
  const ov = (await getI18n()).t.admin.dashboard.overview;
  return (
    <>
      <PageHeader title={ov.title} description={ov.description} />
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <Skeleton className="h-9 w-full max-w-xl rounded-full" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Skeleton className="h-80 rounded-card xl:col-span-2" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function OverviewBody({ searchParams }: { searchParams: PageProps<"/[lang]">["searchParams"] }) {
  const sp = await searchParams;
  const [d, { lang, t }] = await Promise.all([getOverview({ period: one(sp.period), from: one(sp.from), to: one(sp.to) }), getI18n()]);
  return <OverviewView d={d} t={t} lang={lang} />;
}
