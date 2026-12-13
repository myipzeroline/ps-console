import type { Metadata } from "next";
import { Suspense } from "react";
import { ManualView } from "@/components/admin/manual-view";
import { allowedHrefs } from "@/components/admin/nav-items";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { closedPages, manualFor } from "@/content/manual";
import type { Locale } from "@/i18n/config";
import { getI18n } from "@/i18n/rsc";
import { can } from "@/server/services/employee-auth";
import { requireEmployee } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return { title: manualFor(lang).manual.title };
}

/** How to use the back office, for every staff member; the pages they can't open yet are marked. */
export default async function ManualPage() {
  const { lang } = await getI18n();
  const { manual } = manualFor(lang);
  return (
    <>
      <PageHeader title={manual.title} description={manual.description} />
      <Suspense fallback={<Skeleton className="h-[640px] max-w-[46rem] rounded-card" />}>
        <ManualBody lang={lang} />
      </Suspense>
    </>
  );
}

async function ManualBody({ lang }: { lang: Locale }) {
  const viewer = await requireEmployee();
  const { manual, notice } = manualFor(lang);
  const closed = closedPages(
    manual,
    allowedHrefs((p) => can(viewer, p), viewer.isOwner),
  );
  return <ManualView manual={manual} closed={closed} notice={notice} />;
}
