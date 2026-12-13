import { describe, expect, test } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { DEPOSIT_VIEWS, depositWhere, listQuery, parseMoneyList, parseMoneySearch, withdrawalWhere, WITHDRAWAL_VIEWS, allWhere } from "./money-lists";

const now = bkkMs(2026, 12, 13, 15, 0);

describe("what staff typed in a money list's search box", () => {
  test("a deposit or withdrawal number finds that one, whatever its zeros or case", () => {
    expect(parseMoneySearch("DP000123", "DP")).toEqual({ text: "", id: 123, amount: null });
    expect(parseMoneySearch("dp123", "DP")).toEqual({ text: "", id: 123, amount: null });
    expect(parseMoneySearch("WD000045", "WD")).toEqual({ text: "", id: 45, amount: null });
    // another list's number is just text here
    expect(parseMoneySearch("WD000045", "DP")).toEqual({ text: "WD000045", id: null, amount: null });
  });

  test("an amount in baht, with commas, a baht sign or satang, is looked for as an amount (and as text)", () => {
    expect(parseMoneySearch("1,500", "DP")).toEqual({ text: "1,500", id: null, amount: 150_000 });
    expect(parseMoneySearch("฿1,500.50", "DP")).toEqual({ text: "฿1,500.50", id: null, amount: 150_050 });
    expect(parseMoneySearch("500", "DP")).toEqual({ text: "500", id: 500, amount: 50_000 });
  });

  test("a phone, a name or a reference is text", () => {
    expect(parseMoneySearch("0812345678", "DP")).toEqual({ text: "0812345678", id: null, amount: null });
    expect(parseMoneySearch("  สมชาย ใจดี ", "DP")).toEqual({ text: "สมชาย ใจดี", id: null, amount: null });
    expect(parseMoneySearch("", "DP")).toBeNull();
  });
});

describe("a money list read from the address", () => {
  test("the view, the period (7 days unless chosen), the search, the page size (50 unless 25 or 100) and the page", () => {
    const f = parseMoneyList({ view: "credited", period: "30d", q: " DP12 ", per: "100", page: "3" }, DEPOSIT_VIEWS, "all", now);
    expect(f).toMatchObject({ view: "credited", search: "DP12", per: 100, page: 3 });
    expect(f.range.period).toBe("30d");
    const d = parseMoneyList({ view: "nope", per: "7", page: "-1" }, DEPOSIT_VIEWS, "review", now);
    expect(d).toMatchObject({ view: "review", search: "", per: 50, page: 1 });
    expect(d.range).toMatchObject({ period: "7d", from: "2026-12-07", to: "2026-12-13" });
  });

  test("links keep the view, period, search and page size, and start again at page 1", () => {
    const f = parseMoneyList({ view: "all", from: "2026-12-01", to: "2026-12-05", q: "สมชาย", per: "25", page: "2" }, DEPOSIT_VIEWS, "review", now);
    expect(listQuery(f, {})).toBe("?view=all&from=2026-12-01&to=2026-12-05&q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&per=25&page=2");
    expect(listQuery(f, { view: "review", page: 1 })).toBe("?view=review&from=2026-12-01&to=2026-12-05&q=%E0%B8%AA%E0%B8%A1%E0%B8%8A%E0%B8%B2%E0%B8%A2&per=25");
    const plain = parseMoneyList({}, WITHDRAWAL_VIEWS, "pending", now);
    expect(listQuery(plain, {})).toBe("?view=pending&period=7d");
  });
});

describe("the deposits list as SQL: deposits, and money in from LINE not tied to one", () => {
  const list = (params: Record<string, string>) => parseMoneyList(params, DEPOSIT_VIEWS, "all", now);

  test("waiting to be checked: every deposit waiting and every notice to review, whenever they came", () => {
    const w = depositWhere(list({ view: "review", period: "today" }));
    expect(w.deposits?.sql).toContain("d.status = 'pending'");
    expect(w.deposits?.sql).not.toContain("d.created_at");
    expect(w.notices?.sql).toContain("n.status = 'review'");
    expect(w.notices?.sql).not.toContain("n.received_at");
  });

  test("each other view keeps to the period; only money in has no deposit of its own", () => {
    const credited = depositWhere(list({ view: "credited" }));
    expect(credited.deposits?.sql).toContain("d.status = 'approved'");
    expect(credited.deposits?.sql).toContain("d.created_at >= ? AND d.created_at < ?");
    expect(credited.notices).toBeNull();
    const unmatched = depositWhere(list({ view: "unmatched" }));
    expect(unmatched.deposits).toBeNull();
    expect(unmatched.notices?.sql).toContain("n.status IN ('review','ignored')");
    expect(unmatched.notices?.sql).toContain("n.deposit_id IS NULL");
  });

  test("a deposit number finds it in any period, and no money in", () => {
    const w = depositWhere(list({ view: "all", q: "DP000123" }));
    expect(w.deposits?.sql).toContain("d.id = ?");
    expect(w.deposits?.sql).not.toContain("d.created_at");
    expect(w.deposits?.params).toContain(123);
    expect(w.notices).toBeNull();
  });

  test("an amount is matched exactly, names and references partly, without the period being lost", () => {
    const w = depositWhere(list({ view: "all", q: "1,500" }));
    expect(w.deposits?.sql).toContain("d.amount = ?");
    expect(w.deposits?.sql).toContain("d.created_at >= ?");
    expect(w.deposits?.params).toEqual(expect.arrayContaining([150_000, "%1,500%"]));
    expect(w.notices?.sql).toContain("n.amount = ?");
    expect(w.notices?.params).toEqual(expect.arrayContaining([150_000]));
  });

  test("simulated members are never listed", () => {
    expect(depositWhere(list({})).deposits?.sql).toContain("u.is_simulated = 0");
  });
});

describe("the withdrawals list as SQL", () => {
  const list = (params: Record<string, string>) => parseMoneyList(params, WITHDRAWAL_VIEWS, "all", now);

  test("to pay: every withdrawal waiting, whenever asked; paid and refused within the period", () => {
    expect(withdrawalWhere(list({ view: "pending" })).sql).toContain("w.status = 'pending'");
    expect(withdrawalWhere(list({ view: "pending" })).sql).not.toContain("w.created_at");
    expect(withdrawalWhere(list({ view: "paid" })).sql).toContain("w.status = 'approved'");
    expect(withdrawalWhere(list({ view: "rejected" })).sql).toContain("w.created_at >= ?");
  });

  test("a withdrawal number finds it in any period; an account number or slip reference partly", () => {
    const w = withdrawalWhere(list({ q: "WD45" }));
    expect(w.sql).toContain("w.id = ?");
    expect(w.sql).not.toContain("w.created_at");
    const acc = withdrawalWhere(list({ q: "123-4" }));
    expect(acc.sql).toContain("w.bank_account LIKE ?");
    expect(acc.sql).toContain("w.transfer_ref LIKE ?");
  });
});

describe("every money movement, for the audit report", () => {
  test("each kind keeps to the period, and a kind can be shown alone", () => {
    const all = allWhere(parseMoneyList({}, ["all", "wallet", "game", "bank", "points"] as const, "all", now));
    expect(Object.keys(all).sort()).toEqual(["bank", "game", "points", "wallet"]);
    expect(all.wallet?.sql).toContain("t.created_at >= ? AND t.created_at < ?");
    const game = allWhere(parseMoneyList({ view: "game" }, ["all", "wallet", "game", "bank", "points"] as const, "all", now));
    expect(game.wallet).toBeNull();
    expect(game.game?.sql).toContain("g.created_at >= ?");
  });

  test("a search looks at members, references, notes and exact amounts", () => {
    const w = allWhere(parseMoneyList({ q: "500" }, ["all", "wallet", "game", "bank", "points"] as const, "all", now));
    expect(w.wallet?.sql).toContain("t.amount = ? OR t.amount = ?");
    expect(w.wallet?.params).toEqual(expect.arrayContaining([50_000, -50_000, "%500%"]));
    expect(w.bank?.sql).toContain("m.note LIKE ?");
  });
});
