/** Back-office menu data. Plain module so the server can read it to filter by permission. */
import { Banknote, BarChart3, Gamepad2, Gift, Landmark, LayoutDashboard, MessageSquareText, Settings, UserCog, Users, type LucideIcon } from "lucide-react";
import type { Permission } from "@/domain/permissions";
import { REPORT_EXTRA, REPORTS, type ReportId } from "@/domain/reports";

type ItemKey =
  | "dashboardBank"
  | "dashboardGateway"
  | "reports"
  | "line"
  | "chats"
  | "games"
  | "lobby"
  | "members"
  | "blocklist"
  | "finance"
  | "transactions"
  | "lookup"
  | "referrals"
  | "banks"
  | "bankList"
  | "payments"
  | "bankNotices"
  | "telegram"
  | "promotions"
  | "activities"
  | "tournament"
  | "banners"
  | "ticker"
  | "theme"
  | "branding"
  | "settings"
  | "staff"
  | "audit";
export type SectionKey = "dashboard" | "money" | "members" | "chats" | "reports" | "games" | "marketing" | "banking" | "system" | "team";
/**
 * `also`: other permissions that each open the item on their own; `plus`: permissions it needs on top of
 * `need`. `report`: a report page, labelled with the report's title (admin.reports.list).
 */
export type Item = {
  href: string;
  key: ItemKey;
  need: Permission | null;
  also?: Permission[];
  plus?: Permission[];
  ownerOnly?: boolean;
  badge?: "finance" | "game";
  report?: ReportId;
};
/** A main menu: its icon, and the pages under it (just one: the main menu is that page's link). */
export type Section = { key: SectionKey; icon: LucideIcon; items: Item[] };
export type Badges = { finance: number; game: number };

/**
 * The back-office menu, the pages staff use most first. Labels come from the admin dictionary
 * (`shell.sections`, `shell.items`). `need: null` items are open to every staff member; `ownerOnly`
 * items only to owners.
 */
export const NAV: Section[] = [
  {
    key: "dashboard",
    icon: LayoutDashboard,
    items: [
      // Bank accounts: the money overview (every channel), the home page
      { href: "/", key: "dashboardBank", need: "dashboard.view" },
      // Payment Gateway: QR payins and gateway payouts, for staff who saw that section on the dashboard
      { href: "/dashboard/gateway", key: "dashboardGateway", need: "finance.view", also: ["reports.view"], plus: ["dashboard.view"] },
    ],
  },
  {
    key: "money",
    icon: Banknote,
    items: [
      { href: "/finance", key: "finance", need: "finance.view", badge: "finance" },
      { href: "/bank-notices", key: "bankNotices", need: "finance.view" },
      { href: "/transactions", key: "transactions", need: "finance.view" },
      { href: "/lookup", key: "lookup", need: "finance.view" },
    ],
  },
  {
    key: "members",
    icon: Users,
    items: [
      { href: "/members", key: "members", need: "members.view" },
      { href: "/blocklist", key: "blocklist", need: "members.block" },
      { href: "/referrals", key: "referrals", need: "members.view" },
    ],
  },
  { key: "chats", icon: MessageSquareText, items: [{ href: "/chats", key: "chats", need: "chats.view" }] },
  {
    key: "reports",
    icon: BarChart3,
    items: REPORTS.map((id): Item => {
      const extra = REPORT_EXTRA[id];
      return { href: `/reports/${id}`, key: "reports", report: id, need: "reports.view", ...(extra ? { plus: [extra] } : {}) };
    }),
  },
  {
    key: "games",
    icon: Gamepad2,
    items: [
      { href: "/games", key: "games", need: "games.manage", badge: "game" },
      { href: "/lobby", key: "lobby", need: "content.manage" },
    ],
  },
  {
    key: "marketing",
    icon: Gift,
    items: [
      { href: "/promotions", key: "promotions", need: "promotions.manage" },
      { href: "/activities", key: "activities", need: "promotions.manage" },
      { href: "/tournament", key: "tournament", need: "promotions.manage" },
      { href: "/banners", key: "banners", need: "content.manage" },
      { href: "/ticker", key: "ticker", need: "content.manage" },
    ],
  },
  {
    key: "banking",
    icon: Landmark,
    items: [
      { href: "/banks", key: "banks", need: "banks.view" },
      { href: "/bank-list", key: "bankList", need: "banks.view" },
      { href: "/payments", key: "payments", need: "banks.view" },
    ],
  },
  {
    key: "system",
    icon: Settings,
    items: [
      { href: "/settings", key: "settings", need: "settings.manage" },
      { href: "/branding", key: "branding", need: "settings.manage" },
      { href: "/theme", key: "theme", need: "theme.manage" },
      { href: "/telegram", key: "telegram", need: "settings.manage" },
      { href: "/line", key: "line", need: "staff.manage", ownerOnly: true },
    ],
  },
  {
    key: "team",
    icon: UserCog,
    items: [
      { href: "/staff", key: "staff", need: "staff.manage" },
      { href: "/audit", key: "audit", need: "audit.view" },
    ],
  },
];

export const NAV_ITEMS: Item[] = NAV.flatMap((s) => s.items);

/** The menu pages a staff member may open, from what they may do (`has`) and whether they own the system. */
export function allowedHrefs(has: (p: Permission) => boolean, isOwner: boolean): string[] {
  return NAV_ITEMS.filter(
    (i) => (!i.ownerOnly || isOwner) && (i.need === null || has(i.need) || (i.also?.some(has) ?? false)) && (i.plus?.every(has) ?? true),
  ).map((i) => i.href);
}

/** The main menus with the pages a staff member may open (`allowed` hrefs); empty ones left out. */
export function visibleSections(allowed: readonly string[]): Section[] {
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => allowed.includes(i.href)) })).filter((s) => s.items.length > 0);
}

/** Does this page (or one under it, e.g. /members/12) belong to the menu link `href`? */
export function isUnder(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** The main menu holding the page being viewed (null: a page outside the menu, e.g. the profile). */
export function sectionOf(pathname: string | null): SectionKey | null {
  if (pathname === null) return null;
  return NAV.find((s) => s.items.some((i) => isUnder(pathname, i.href)))?.key ?? null;
}

/** What waits inside a main menu, for its closed header. */
export function sectionBadge(section: Section, badges: Badges | null): number {
  if (!badges) return 0;
  return section.items.reduce((sum, i) => sum + (i.badge ? badges[i.badge] : 0), 0);
}
