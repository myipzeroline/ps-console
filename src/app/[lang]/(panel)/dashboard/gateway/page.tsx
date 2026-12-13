import Link from "next/link";
import { AlertTriangle, QrCode } from "lucide-react";
import { Suspense } from "react";
import { DashboardPeriod } from "@/components/admin/dashboard-period";
import { GatewayOverview } from "@/components/admin/gateway-overview";
import { ServerTimeSync } from "@/components/ui/clock";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getGatewayDashboard } from "@/server/data/dashboard";

export const generateMetadata = () => titled((t) => t.admin.dashboard.gatewayTitle);

export default async function GatewayDashboard({ searchParams }: PageProps<"/[lang]/dashboard/gateway">) {
  const db = (await getI18n()).t.admin.dashboard;
  return (
    <>
      <PageHeader title={db.gatewayTitle} description={db.gatewayDescription} />
      <Suspense fallback={<GatewaySkeleton />}>
        <GatewayBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function GatewaySkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <Skeleton className="h-9 w-full max-w-xl rounded-full" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-80 rounded-card" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function GatewayBody({ searchParams }: { searchParams: PageProps<"/[lang]/dashboard/gateway">["searchParams"] }) {
  const sp = await searchParams;
  const [d, { lang, t }] = await Promise.all([getGatewayDashboard({ period: one(sp.period), from: one(sp.from), to: one(sp.to) }), getI18n()]);
  const db = t.admin.dashboard;
  return (
    <div className="flex flex-col gap-5">
      <ServerTimeSync serverNow={d.serverNow} />
      <DashboardPeriod basePath="/dashboard/gateway" range={d.range} lang={lang} t={t} />
      {d.stalled && (
        <p role="alert" className="flex items-center gap-3 rounded-card bg-danger-soft px-4 py-3 text-sm text-danger">
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{db.stalled}</span>
        </p>
      )}
      {d.gateway.configured ? (
        <GatewayOverview s={d.gateway} range={d.range} t={t} manage={d.manage} />
      ) : (
        <Card>
          <EmptyState
            icon={<QrCode className="size-6" aria-hidden="true" />}
            title={db.gatewayOff}
            description={d.manage ? db.gatewayOffHint : db.gatewayOffAsk}
            action={
              d.manage ? (
                <Link href="/payments" className="inline-flex h-10 items-center rounded-control bg-ink px-5 text-sm font-semibold text-white">
                  {db.gatewayOffLink}
                </Link>
              ) : undefined
            }
          />
        </Card>
      )}
    </div>
  );
}
