import { Suspense } from "react";
import { PushPanel } from "@/components/admin/push-panel";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getPushPage } from "@/server/data/push";

export const generateMetadata = () => titled((t) => t.admin.content.push.title);

export default async function PushPage() {
  const p = (await getI18n()).t.admin.content.push;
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
  return <PushPanel view={await getPushPage()} />;
}
