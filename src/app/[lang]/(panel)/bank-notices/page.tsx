import Link from "next/link";
import { Suspense } from "react";
import { BankNoticeList } from "@/components/admin/bank-notice-list";
import { Badge, Card, PageHeader, Skeleton, TabLinks } from "@/components/ui/primitives";
import { fmt } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getBankNoticesPage, type NoticeView } from "@/server/data/bank-notices";

export const generateMetadata = () => titled((t) => t.admin.content.bankNotices.title);

export default async function AdminBankNoticesPage({ searchParams }: PageProps<"/[lang]/bank-notices">) {
  const p = (await getI18n()).t.admin.content.bankNotices;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/[lang]/bank-notices">, "searchParams">) {
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const asked = first(sp.view);
  const view: NoticeView = asked === "matched" || asked === "all" ? asked : "review";
  const [data, { lang, t }] = await Promise.all([getBankNoticesPage(view, Number(first(sp.page)) || 1), getI18n()]);
  const p = t.admin.content.bankNotices;
  if (!data.ready) return <Card className="px-4 py-8 text-center text-sm text-ink-3">{p.notReady}</Card>;
  const live = data.line.connected && data.line.workerOnline;

  return (
    <div className="flex flex-col gap-4">
      {data.bound === 0 ? (
        <Card className="flex flex-col gap-2 p-5">
          <p className="font-semibold">{p.notBound}</p>
          <p className="text-sm text-ink-3">{p.notBoundHint}</p>
          <Link href="/banks" className="self-start text-sm font-medium text-brand underline-offset-2 hover:underline">
            {p.toBanks}
          </Link>
        </Card>
      ) : (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
          <Badge tone={live ? "success" : "warning"}>{live ? p.lineOn : p.lineOff}</Badge>
          {fmt(p.bound, { n: data.bound })}
          {!live && <span className="text-xs text-ink-3">{p.lineOffHint}</span>}
        </p>
      )}

      <TabLinks
        label={p.title}
        items={(["review", "matched", "all"] as const).map((v) => ({
          href: v === "review" ? "/bank-notices" : `/bank-notices?view=${v}`,
          label: p.tabs[v],
          active: view === v,
          count: data.counts[v],
        }))}
      />

      <BankNoticeList notices={data.notices} canLink={data.can.link} empty={p.none[view]} lang={lang} p={p} />

      {data.pages > 1 && (
        <nav aria-label={p.pages} className="flex items-center justify-between text-sm">
          {data.page > 1 ? (
            <Link href={`/bank-notices?view=${view}&page=${data.page - 1}`} className="font-medium text-brand hover:underline">
              {p.prev}
            </Link>
          ) : (
            <span />
          )}
          <span className="tnum text-ink-3">{fmt(p.pageOf, { page: data.page, pages: data.pages })}</span>
          {data.page < data.pages ? (
            <Link href={`/bank-notices?view=${view}&page=${data.page + 1}`} className="font-medium text-brand hover:underline">
              {p.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
