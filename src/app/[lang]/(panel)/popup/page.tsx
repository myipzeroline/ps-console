import { Suspense } from "react";
import { PopupManager } from "@/components/admin/login-popup";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getPopupPage } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.popup.title);

export default async function PopupPage() {
  const p = (await getI18n()).t.admin.content.popup;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <Suspense fallback={<Skeleton className="h-[560px] rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const { popup, theme } = await getPopupPage();
  return <PopupManager popup={popup} theme={theme} />;
}
