import { Suspense } from "react";
import { TickerForm } from "@/components/admin/ticker-form";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getTickerPage } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.ticker.title);

export default async function TickerPage() {
  const p = (await getI18n()).t.admin.content.ticker;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const data = await getTickerPage();
  return <TickerForm initial={data.ticker} legacy={data.legacy} serverNow={data.now} />;
}
