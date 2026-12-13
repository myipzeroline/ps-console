import { describe, expect, test } from "vitest";
import { REPORTS } from "@/domain/reports";
import type { Permission } from "@/domain/permissions";
import { allowedHrefs, landingPage, NAV, NAV_ITEMS, sectionBadge, sectionOf, visibleSections } from "./nav-items";

describe("the back-office menu: main menus with their pages", () => {
  test("ordered by how often staff need them: dashboard, deposits and withdrawals, members first", () => {
    expect(NAV.slice(0, 3).map((s) => s.key)).toEqual(["dashboard", "money", "members"]);
    expect(NAV.slice(-2).map((s) => s.key)).toEqual(["team", "manual"]);
  });

  test("the user guide: the last main menu, a single page every staff member may open", () => {
    expect(NAV.at(-1)).toMatchObject({ key: "manual", items: [{ href: "/manual", key: "manual", need: null }] });
    expect(allowedHrefs(() => false, false)).toEqual(["/manual"]);
    expect(sectionOf("/manual")).toBe("manual");
  });

  test("every page sits in exactly one main menu, once", () => {
    const hrefs = NAV_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).not.toContain("/whats-new");
    expect(hrefs).not.toContain("/news");
  });

  test("deposits and withdrawals: deposits (with money in from LINE), withdrawals, the account statement, each with its own count", () => {
    const money = NAV.find((s) => s.key === "money")!;
    expect(money.items.map((i) => [i.href, i.badge])).toEqual([
      ["/deposits", "deposits"],
      ["/withdrawals", "withdrawals"],
      ["/transactions", undefined],
    ]);
    expect(sectionOf("/deposits")).toBe("money");
  });

  test("members: all members, then blocking them", () => {
    const members = NAV.find((s) => s.key === "members")!;
    expect(members.items.slice(0, 2).map((i) => i.href)).toEqual(["/members", "/blocklist"]);
  });

  test("dashboard: the overview (home), bank accounts, Payment Gateway, point activities, tournament", () => {
    const dashboard = NAV.find((s) => s.key === "dashboard")!;
    expect(dashboard.items.map((i) => [i.href, i.key])).toEqual([
      ["/", "dashboardOverview"],
      ["/dashboard/bank", "dashboardBank"],
      ["/dashboard/gateway", "dashboardGateway"],
      ["/dashboard/activities", "dashboardActivities"],
      ["/dashboard/tournament", "dashboardTournament"],
    ]);
    expect(sectionOf("/dashboard/tournament")).toBe("dashboard");
    expect(sectionOf("/dashboard/bank")).toBe("dashboard");
  });

  test("the overview and the bank accounts dashboard open with the dashboard permission alone", () => {
    const only = (...perms: string[]) => (p: Permission) => perms.includes(p);
    expect(allowedHrefs(only("dashboard.view"), false)).toEqual(expect.arrayContaining(["/", "/dashboard/bank"]));
    expect(allowedHrefs(only("finance.view"), false)).not.toContain("/");
  });

  test("after signing in: the overview, or the first page a staff member may open when they can't see it", () => {
    expect(landingPage(["/", "/dashboard/bank", "/deposits", "/manual"])).toBe("/");
    expect(landingPage(["/deposits", "/withdrawals", "/manual"])).toBe("/deposits");
    expect(landingPage(["/manual"])).toBe("/manual");
    expect(landingPage([])).toBe("/manual");
  });

  test("the activities and tournament dashboards: the dashboard plus promotions or reports", () => {
    const only = (...perms: Permission[]) => (p: Permission) => perms.includes(p);
    expect(allowedHrefs(only("dashboard.view", "promotions.manage"), false)).toEqual(expect.arrayContaining(["/dashboard/activities", "/dashboard/tournament"]));
    expect(allowedHrefs(only("dashboard.view", "reports.view"), false)).toContain("/dashboard/activities");
    expect(allowedHrefs(only("promotions.manage"), false)).not.toContain("/dashboard/activities");
    expect(allowedHrefs(only("dashboard.view", "finance.view"), false)).not.toContain("/dashboard/tournament");
  });

  test("the Payment Gateway dashboard: the dashboard plus finance or reports, as its section was", () => {
    const only = (...perms: Permission[]) => (p: Permission) => perms.includes(p);
    expect(allowedHrefs(only("dashboard.view"), false)).toContain("/");
    expect(allowedHrefs(only("dashboard.view"), false)).not.toContain("/dashboard/gateway");
    expect(allowedHrefs(only("dashboard.view", "finance.view"), false)).toContain("/dashboard/gateway");
    expect(allowedHrefs(only("dashboard.view", "reports.view"), false)).toContain("/dashboard/gateway");
    expect(allowedHrefs(only("finance.view"), false)).not.toContain("/dashboard/gateway");
    // with the dashboard permission alone: the overview and the bank accounts dashboard
    expect(visibleSections(allowedHrefs(only("dashboard.view"), false))[0].items.map((i) => i.href)).toEqual(["/", "/dashboard/bank"]);
  });

  test("reports: every money movement first, then every report as its own page, in the reports' order, named by its title", () => {
    const reports = NAV.find((s) => s.key === "reports")!;
    expect(reports.items[0]).toMatchObject({ href: "/reports/all", key: "allTransactions", need: "reports.view" });
    expect(reports.items.slice(1).map((i) => i.href)).toEqual(REPORTS.map((id) => `/reports/${id}`));
    expect(reports.items.slice(1).map((i) => i.report)).toEqual([...REPORTS]);
    expect(sectionOf("/reports/staff")).toBe("reports");
  });

  test("the pages a staff member may open follow their permissions", () => {
    const only = (...perms: Permission[]) => (p: Permission) => perms.includes(p);
    const reportsOnly = allowedHrefs(only("reports.view"), false);
    expect(reportsOnly).toContain("/reports/daily");
    // who did what is the audit's: the staff activity report needs that permission too
    expect(reportsOnly).not.toContain("/reports/staff");
    expect(allowedHrefs(only("reports.view", "audit.view"), false)).toContain("/reports/staff");
    expect(allowedHrefs(only("audit.view"), false).filter((h) => h.startsWith("/reports"))).toEqual([]);
    // owner-only pages
    expect(allowedHrefs(() => true, false)).not.toContain("/line");
    expect(allowedHrefs(() => true, true)).toContain("/line");
  });

  test("a staff member sees only the pages they may open; a main menu with none left is gone", () => {
    const seen = visibleSections(["/", "/members", "/deposits", "/withdrawals"]);
    expect(seen.map((s) => s.key)).toEqual(["dashboard", "money", "members"]);
    expect(seen.find((s) => s.key === "money")!.items.map((i) => i.href)).toEqual(["/deposits", "/withdrawals"]);
    expect(visibleSections([])).toEqual([]);
  });

  test("the page being viewed opens its main menu, sub-pages included", () => {
    expect(sectionOf("/")).toBe("dashboard");
    expect(sectionOf("/members/12")).toBe("members");
    expect(sectionOf("/blocklist")).toBe("members");
    expect(sectionOf("/reports/daily")).toBe("reports");
    expect(sectionOf("/profile")).toBeNull();
    expect(sectionOf(null)).toBeNull();
  });

  test("a closed main menu still shows how many items wait inside it", () => {
    const money = visibleSections(["/deposits", "/withdrawals", "/transactions"]).find((s) => s.key === "money")!;
    expect(sectionBadge(money, { deposits: 3, withdrawals: 1, game: 2 })).toBe(4);
    const games = visibleSections(["/games", "/lobby"]).find((s) => s.key === "games")!;
    expect(sectionBadge(games, { deposits: 3, withdrawals: 1, game: 2 })).toBe(2);
    expect(sectionBadge(games, null)).toBe(0);
  });
});
