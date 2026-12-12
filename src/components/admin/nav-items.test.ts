import { describe, expect, test } from "vitest";
import { NAV, NAV_ITEMS, sectionBadge, sectionOf, visibleSections } from "./nav-items";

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

  test("members: all members, then blocking them", () => {
    const members = NAV.find((s) => s.key === "members")!;
    expect(members.items.slice(0, 2).map((i) => i.href)).toEqual(["/members", "/blocklist"]);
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
