import { Suspense } from "react";
import { LookupView } from "@/components/admin/lookup-view";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { lookupReference } from "@/server/data/lookup";

export const generateMetadata = () => titled((t) => t.admin.ops.lookup.title);

export default async function LookupPage({ searchParams }: PageProps<"/[lang]/lookup">) {
  const lk = (await getI18n()).t.admin.ops.lookup;
  return (
    <>
      <PageHeader title={lk.title} description={lk.description} />
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <LookupBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function LookupBody({ searchParams }: Pick<PageProps<"/[lang]/lookup">, "searchParams">) {
  const sp = await searchParams;
  const [found, { lang, t }] = await Promise.all([lookupReference(one(sp.q) ?? ""), getI18n()]);
  return <LookupView found={found} t={t} lang={lang} />;
}
