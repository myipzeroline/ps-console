import Link from "next/link";
import { Suspense } from "react";
import { TournamentForm } from "@/components/admin/tournament";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getTournamentSettings } from "@/server/data/tournament";

export const generateMetadata = () => titled((t) => t.admin.content.tournament.title);

/** The tournament's settings. Its standings, settling and payouts are on the tournament dashboard. */
export default async function AdminTournamentPage() {
  const tn = (await getI18n()).t.admin.content.tournament;
  return (
    <>
      <PageHeader title={tn.title} description={tn.description} />
      <p className="-mt-2 mb-5 text-sm text-ink-2">
        {tn.dashboardMoved}{" "}
        <Link href="/dashboard/tournament" className="font-semibold text-brand hover:underline">
          {tn.dashboardLink}
        </Link>
      </p>
      <Suspense fallback={<Skeleton className="h-[480px] rounded-card" />}>
        <TournamentSettingsBody />
      </Suspense>
    </>
  );
}

async function TournamentSettingsBody() {
  return <TournamentForm initial={await getTournamentSettings()} />;
}
