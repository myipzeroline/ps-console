/**
 * What staff see on the "what's new" page: one line per change. For each change people can notice,
 * add an item here and its line under `admin.ops.whatsNew.items` in every language. Technical notes
 * belong in CHANGELOG.md.
 */
import type { Permission } from "./permissions";

/** The member site, then the back office. */
export const AREAS = ["member", "admin"] as const;
export const KINDS = ["added", "changed", "removed"] as const;
export type Area = (typeof AREAS)[number];
export type Kind = (typeof KINDS)[number];

export type WhatsNewKey =
  | "memberSite" | "memberGameAccount" | "memberWallet" | "memberLotteryRemoved"
  | "gamePage" | "memberGame" | "financeGame" | "gameReports" | "rewardsGame" | "adminLotteryRemoved";

export interface WhatsNewItem {
  key: WhatsNewKey;
  area: Area;
  kind: Kind;
  /** The back-office page it is about, offered only to staff who may open it. */
  link?: { href: string; need: Permission };
}

export interface Release {
  /** "YYYY-MM-DD" */
  day: string;
  items: WhatsNewItem[];
}

/** Newest first. */
export const RELEASES: readonly Release[] = [
  {
    day: "2026-12-11",
    items: [
      { key: "memberSite", area: "member", kind: "added" },
      { key: "memberGameAccount", area: "member", kind: "added" },
      { key: "memberWallet", area: "member", kind: "changed" },
      { key: "memberLotteryRemoved", area: "member", kind: "removed" },
      { key: "gamePage", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
      { key: "memberGame", area: "admin", kind: "added", link: { href: "/members", need: "members.view" } },
      { key: "financeGame", area: "admin", kind: "changed", link: { href: "/finance", need: "finance.view" } },
      { key: "gameReports", area: "admin", kind: "changed", link: { href: "/reports", need: "reports.view" } },
      { key: "rewardsGame", area: "admin", kind: "changed", link: { href: "/settings", need: "settings.manage" } },
      { key: "adminLotteryRemoved", area: "admin", kind: "removed" },
    ],
  },
];

/** In the order of AREAS and KINDS, without empty parts. */
export function byAreaAndKind<T extends { area: Area; kind: Kind }>(items: readonly T[]) {
  return AREAS.map((area) => ({
    area,
    kinds: KINDS.map((kind) => ({ kind, items: items.filter((i) => i.area === area && i.kind === kind) })).filter((k) => k.items.length > 0),
  })).filter((a) => a.kinds.length > 0);
}
