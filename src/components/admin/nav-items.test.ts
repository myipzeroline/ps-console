import { describe, expect, test } from "vitest";
import { REPORTS } from "@/domain/reports";
import type { Permission } from "@/domain/permissions";
import { allowedHrefs, NAV, NAV_ITEMS, sectionBadge, sectionOf, visibleSections } from "./nav-items";

describe("the back-office menu: main menus with their pages", () => {
  test("ordered by how often staff need them: dashboard, deposits and withdrawals, members first", () => {
    expect(NAV.slice(0, 3).map((s) => s.key)).toEqual(["dashboard", "money", "members"]);
    expect(NAV.at(-1)?.key).toBe("team");
  });

  test("every page sits in exactly one main menu, once", () => {
    const hrefs = NAV_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).not.toContain("/whats-new");
    expect(hrefs).not.toContain("/news");
  });

  test("deposits and withdrawals: the requests, LINE notices, the account statement, and looking up any reference", () => {
    const money = NAV.find((s) => s.key === "money")!;
    expect(money.items.map((i) => i.href)).toEqual(["/finance", "/bank-notices", "/transactions", "/lookup"]);
  });

  test("members: all members, then blocking them", () => {
    const members = NAV.find((s) => s.key === "members")!;
    expect(members.items.slice(0, 2).map((i) => i.href)).toEqual(["/members", "/blocklist"]);
  });

  test("dashboard: bank accounts (the money overview, home) then Payment Gateway, each its own page", () => {
    const dashboard = NAV.find((s) => s.key === "dashboard")!;
    expect(dashboard.items.map((i) => [i.href, i.key])).toEqual([
      ["/", "dashboardBank"],
      ["/dashboard/gateway", "dashboardGateway"],
    ]);
    expect(sectionOf("/dashboard/gateway")).toBe("dashboard");
  });

  test("the Payment Gateway dashboard: the dashboard plus finance or reports, as its section was", () => {
    const only = (...perms: Permission[]) => (p: Permission) => perms.includes(p);
    expect(allowedHrefs(only("dashboard.view"), false)).toContain("/");
    expect(allowedHrefs(only("dashboard.view"), false)).not.toContain("/dashboard/gateway");
    expect(allowedHrefs(only("dashboard.view", "finance.view"), false)).toContain("/dashboard/gateway");
    expect(allowedHrefs(only("dashboard.view", "reports.view"), false)).toContain("/dashboard/gateway");
    expect(allowedHrefs(only("finance.view"), false)).not.toContain("/dashboard/gateway");
    // with only the overview, the dashboard stays a single link
    expect(visibleSections(allowedHrefs(only("dashboard.view"), false))[0].items.map((i) => i.href)).toEqual(["/"]);
  });

  test("reports: every report is its own page under the reports menu, in the reports' order, named by its title", () => {
    const reports = NAV.find((s) => s.key === "reports")!;
    expect(reports.items.map((i) => i.href)).toEqual(REPORTS.map((id) => `/reports/${id}`));
    expect(reports.items.map((i) => i.report)).toEqual([...REPORTS]);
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
    const seen = visibleSections(["/", "/members", "/finance", "/bank-notices"]);
    expect(seen.map((s) => s.key)).toEqual(["dashboard", "money", "members"]);
    expect(seen.find((s) => s.key === "money")!.items.map((i) => i.href)).toEqual(["/finance", "/bank-notices"]);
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
    const money = visibleSections(["/finance", "/transactions"]).find((s) => s.key === "money")!;
    expect(sectionBadge(money, { finance: 3, game: 2 })).toBe(3);
    const games = visibleSections(["/games", "/lobby"]).find((s) => s.key === "games")!;
    expect(sectionBadge(games, { finance: 3, game: 2 })).toBe(2);
    expect(sectionBadge(games, null)).toBe(0);
  });
});
