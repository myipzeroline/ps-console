import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Megaphone } from "lucide-react";
import { io } from "next/cache";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand/logo";
import { ActiveMobileNav, MobileNav } from "@/components/admin/mobile-nav";
import { ActiveAdminNav, AdminNav, type NavState } from "@/components/admin/nav";
import { ConfirmProvider } from "@/components/admin/confirm";
import { NAV_GROUPS } from "@/components/admin/nav-items";
import { ProfileMenu } from "@/components/admin/profile-menu";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { SessionWatch } from "@/components/shell/session-watch";
import { Skeleton } from "@/components/ui/primitives";
import { fmt } from "@/i18n/format";
import { Provide } from "@/i18n/provide";
import { getI18n } from "@/i18n/rsc";
import { q1 } from "@/server/db";
import { requireEmployeeAllowingPasswordChange } from "@/server/data/admin";
import { can } from "@/server/services/employee-auth";
import { getEmployee, needsTotpSetup } from "@/server/session";
import { memberSiteUrl } from "@/server/member-site";
import { StaffAlerts } from "@/components/admin/staff-alerts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: t.admin.shell.title, template: fmt(t.admin.shell.titleTemplate, { brand: t.common.brand }) },
    robots: { index: false, follow: false },
  };
}

async function navState(): Promise<NavState | null> {
  const viewer = await getEmployee();
  if (!viewer) return null;
  await io();
  // Until the password is changed (or 2-step sign-in set up, when required) only the security page opens.
  if (viewer.mustChangePassword || (await needsTotpSetup(viewer))) return { allowed: ["/security"], badges: { finance: 0, game: 0 } };
  const allowed = NAV_GROUPS.flatMap((g) => g.items)
    .filter((i) => (!i.ownerOnly || viewer.isOwner) && (i.need === null || can(viewer, i.need) || (i.also?.some((p) => can(viewer, p)) ?? false)))
    .map((i) => i.href);
  const wantFinance = can(viewer, "finance.view");
  const wantGame = can(viewer, "games.manage");
  // The pussy888 badge: transfers still without an answer after 5 minutes (they need a look).
  const counts =
    wantFinance || wantGame
      ? await q1<{ f: number; g: number }>(
          `SELECT
             ${wantFinance ? "(SELECT COUNT(*) FROM deposits WHERE status = 'pending') + (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending')" : "0"} AS f,
             ${wantGame ? "(SELECT COUNT(*) FROM game_transfers WHERE status IN ('pending','unknown') AND updated_at < ?)" : "0"} AS g`,
          ...(wantGame ? [Date.now() - 5 * 60_000] : []),
        )
      : undefined;
  return { allowed, badges: { finance: Number(counts?.f ?? 0), game: Number(counts?.g ?? 0) } };
}

async function LiveNav() {
  const state = await navState();
  if (!state) return <AdminNav pathname={null} state={null} />;
  return <ActiveAdminNav state={state} />;
}

// BrandMark reads on the server, so it is passed into the client drawer.
async function LiveMobileNav() {
  const state = await navState();
  if (!state) return <MobileNav pathname={null} state={null} brand={<BrandMark />} />;
  return <ActiveMobileNav state={state} brand={<BrandMark />} />;
}

/** New deposits, withdrawals and a low agent credit, for staff who can see the finance pages. */
async function LiveAlerts() {
  const state = await navState();
  return state?.allowed.includes("/finance") ? <StaffAlerts /> : null;
}

/**
 * Every panel page sits behind a signed-in employee. Pages still authorize themselves (their data
 * readers call requireEmployee(permission)); this gate only lets an employee who must change their
 * password or set up 2-step sign-in reach /security, which requireEmployee would redirect to.
 */
async function AdminGate({ children }: { children: React.ReactNode }) {
  await requireEmployeeAllowingPasswordChange();
  return children;
}

export default async function AdminLayout({ children }: LayoutProps<"/[lang]">) {
  const { t } = await getI18n();
  const sh = t.admin.shell;
  const siteUrl = memberSiteUrl();
  return (
    <Provide ns={["admin"]}>
      <ConfirmProvider>
        <SessionWatch />
        <Suspense fallback={null}>
          <LiveAlerts />
        </Suspense>
        <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
          <aside className="sticky top-0 hidden h-dvh flex-col bg-ink text-white lg:flex">
            <Link href="/" className="flex h-16 shrink-0 items-center gap-2.5 px-5">
              <BrandMark />
              <span className="font-semibold whitespace-nowrap">{sh.title}</span>
            </Link>
            <Suspense fallback={<AdminNav pathname={null} state={null} />}>
              <LiveNav />
            </Suspense>
            <p className="px-5 py-4 text-xs text-on-deep-2">{t.common.brand}</p>
          </aside>
          <div className="flex min-w-0 flex-col">
            <header className="sticky top-0 z-30 border-b border-line bg-surface">
              <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
                <Suspense fallback={<MobileNav pathname={null} state={null} brand={null} />}>
                  <LiveMobileNav />
                </Suspense>
                <Link href="/" className="flex items-center gap-2 lg:hidden">
                  <BrandMark />
                  <span className="font-semibold">{sh.title}</span>
                </Link>
                <div className="flex-1" />
                {siteUrl && (
                  <a
                    href={siteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium text-ink-2 hover:bg-panel hover:text-ink"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{sh.viewSite}</span>
                  </a>
                )}
                {/* For every signed-in employee, so it sits in the header and not in the permission-filtered menu. */}
                <Link
                  href="/whats-new"
                  aria-label={sh.items.whatsNew}
                  className="inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium text-ink-2 hover:bg-panel hover:text-ink"
                >
                  <Megaphone className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{sh.items.whatsNew}</span>
                </Link>
                <LanguageSwitcher />
                <ProfileMenu />
              </div>
            </header>
            <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
              <Suspense fallback={<Skeleton className="h-[480px] rounded-card" />}>
                <AdminGate>{children}</AdminGate>
              </Suspense>
            </main>
          </div>
        </div>
      </ConfirmProvider>
    </Provide>
  );
}
