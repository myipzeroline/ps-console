import Link from "next/link";
import { Suspense } from "react";
import { CheckinForm } from "@/components/admin/activities/checkin-form";
import { LevelsForm } from "@/components/admin/activities/levels-form";
import { MissionsForm } from "@/components/admin/activities/missions-form";
import { ShopForm } from "@/components/admin/activities/shop-form";
import { WheelForm } from "@/components/admin/activities/wheel-form";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminActivities } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.activities.title);

/** The point activities' settings. What members did with them (figures, charts, latest wins) is on their dashboard. */
export default async function AdminActivitiesPage() {
  const ac = (await getI18n()).t.admin.content.activities;
  return (
    <>
      <PageHeader title={ac.title} description={ac.description} />
      <p className="-mt-2 mb-5 text-sm text-ink-2">
        {ac.dashboardMoved}{" "}
        <Link href="/dashboard/activities" className="font-semibold text-brand hover:underline">
          {ac.dashboardLink}
        </Link>
      </p>
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <ActivitiesBody />
      </Suspense>
    </>
  );
}

async function ActivitiesBody() {
  const [data, { t }] = await Promise.all([getAdminActivities(), getI18n()]);
  const ac = t.admin.content.activities;
  return (
    <div className="flex flex-col gap-6">
      {!data.ready && <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{ac.notReady}</p>}
      <WheelForm initial={data.settings.wheel} pointRule={data.pointRule} />
      {/* Their estimates compare against the wheel as it is saved. */}
      <CheckinForm initial={data.settings.checkin} wheel={data.settings.wheel} />
      <ShopForm initial={data.settings.shop} wheel={data.settings.wheel} pointRule={data.pointRule} />
      <MissionsForm initial={data.settings.missions} checkinOn={data.settings.checkin.enabled} wheelOn={data.settings.wheel.enabled} />
      <LevelsForm initial={data.settings.levels} />
    </div>
  );
}
