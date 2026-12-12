import { Suspense } from "react";
import { BankListTable } from "@/components/admin/bank-list";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { fmt } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getBankListPage } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.bankList.title);

export default async function BankListPage() {
  const p = (await getI18n()).t.admin.content.bankList;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const [data, { t }] = await Promise.all([getBankListPage(), getI18n()]);
  const p = t.admin.content.bankList;
  const on = data.banks.filter((b) => b.on).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">
        {fmt(p.onCount, { n: on, total: data.banks.length })}
        {!data.can.manage && <span className="ml-2 text-ink-3">{p.viewOnly}</span>}
      </p>
      <BankListTable banks={data.banks} canManage={data.can.manage} />
    </div>
  );
}
