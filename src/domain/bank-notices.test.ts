import { describe, expect, test } from "vitest";
import {
  accountMatches,
  bindingProblem,
  decideMatch,
  noticeFingerprint,
  parseNotice,
  senderBankCode,
  senderMatches,
  type DepositCandidate,
} from "./bank-notices";

// The two samples staff sent (12 Dec 2026), as the chat shows them.
const SCB = `รายการเงินเข้า
+20.00 บาท
จากบัญชี นาย เสกสรร ให X-5876
กสิกรไทย
เข้าบัญชี X-9909
วันที่/เวลา 01/12/2026 13:42
ยอดเงินที่ใช้ได้ 4,777.38 บาท`;

const KBANK = `รายการเงินเข้า
12 ธ.ค. 69 11:03 น.
เข้าบัญชี xxx-x-x4587-x
จำนวนเงิน 10.00 บาท
ยอดเงินคงเหลือ 1,149.82 บาท`;

/** Bangkok wall-clock time as epoch ms. */
const bkk = (y: number, mo: number, d: number, h: number, mi: number) => Date.UTC(y, mo - 1, d, h, mi) - 7 * 3_600_000;

describe("reading SCB notifications", () => {
  test("reads the sample: amount, our account, the sender, the bank's time and the balance", () => {
    expect(parseNotice("scb", SCB)).toEqual({
      kind: "incoming",
      amount: 20_00,
      accountHint: "X-9909",
      at: bkk(2026, 12, 1, 13, 42),
      balance: 4_777_38,
      from: { name: "นาย เสกสรร ให", account: "X-5876", bank: "กสิกรไทย" },
    });
  });

  test("reads the same words laid out on one line or split differently (cards)", () => {
    const flat = SCB.replace(/\n/g, " ");
    const split = SCB.replace("+20.00 บาท", "+20.00\nบาท").replace("วันที่/เวลา ", "วันที่/เวลา\n");
    expect(parseNotice("scb", flat)).toEqual(parseNotice("scb", SCB));
    expect(parseNotice("scb", split)).toEqual(parseNotice("scb", SCB));
  });

  test("a Buddhist-era year reads the same", () => {
    const r = parseNotice("scb", SCB.replace("01/12/2026", "01/12/2569"));
    expect(r.kind === "incoming" && r.at).toBe(bkk(2026, 12, 1, 13, 42));
  });

  test("money going out, news and broken notices are told apart", () => {
    expect(parseNotice("scb", SCB.replace("รายการเงินเข้า", "รายการเงินออก"))).toEqual({ kind: "outgoing" });
    expect(parseNotice("scb", "SCB EASY โปรโมชั่นพิเศษ รับเงินคืน 10%")).toEqual({ kind: "other" });
    expect(parseNotice("scb", "รายการเงินเข้า เข้าบัญชี X-9909")).toEqual({ kind: "unreadable" });
    expect(parseNotice("scb", "รายการเงินเข้า +20.00 บาท")).toEqual({ kind: "unreadable" });
  });

  test("a sender it cannot read is kept as written, without an account or bank", () => {
    const r = parseNotice("scb", SCB.replace("จากบัญชี นาย เสกสรร ให X-5876\nกสิกรไทย", "จากบัญชี พร้อมเพย์ วอลเล็ต"));
    expect(r.kind === "incoming" && r.from).toEqual({ name: "พร้อมเพย์ วอลเล็ต", account: "", bank: "" });
  });
});

describe("reading KBank notifications", () => {
  test("reads the sample: Thai month, Buddhist two-digit year, masked account", () => {
    expect(parseNotice("kbank", KBANK)).toEqual({
      kind: "incoming",
      amount: 10_00,
      accountHint: "xxx-x-x4587-x",
      at: bkk(2026, 12, 12, 11, 3),
      balance: 1_149_82,
      from: null,
    });
  });

  test("reads it on one line, and refuses money going out", () => {
    expect(parseNotice("kbank", KBANK.replace(/\n/g, " "))).toEqual(parseNotice("kbank", KBANK));
    expect(parseNotice("kbank", KBANK.replace("รายการเงินเข้า", "รายการเงินออก"))).toEqual({ kind: "outgoing" });
    expect(parseNotice("kbank", "รายการเงินเข้า 12 ธ.ค. 69 11:03 น. จำนวนเงิน 10.00 บาท")).toEqual({ kind: "unreadable" });
  });

  test("large amounts with thousands separators", () => {
    const r = parseNotice("kbank", KBANK.replace("10.00", "45,000.30"));
    expect(r.kind === "incoming" && r.amount).toBe(45_000_30);
  });
});

describe("which of our accounts a notice is about", () => {
  test("SCB shows the last four digits", () => {
    expect(accountMatches("1234569909", "X-9909")).toBe(true);
    expect(accountMatches("123-4-56990-9", "X-9909")).toBe(true); // dashes do not matter
    expect(accountMatches("1234569099", "X-9909")).toBe(false);
    expect(accountMatches("1234569908", "X-9909")).toBe(false);
  });

  test("KBank shows digits in place: xxx-x-x4587-x", () => {
    expect(accountMatches("1234345875", "xxx-x-x4587-x")).toBe(true);
    expect(accountMatches("123-4-34587-5", "xxx-x-x4587-x")).toBe(true);
    expect(accountMatches("1234345885", "xxx-x-x4587-x")).toBe(false);
    expect(accountMatches("12345875", "xxx-x-x4587-x")).toBe(false);
  });

  test("too few digits never decide", () => {
    expect(accountMatches("1234569909", "X-909")).toBe(false);
    expect(accountMatches("1234569909", "")).toBe(false);
  });
});

describe("one bank transaction is counted once", () => {
  test("the same transaction gives the same fingerprint, whichever message carried it", () => {
    const a = parseNotice("scb", SCB);
    const b = parseNotice("scb", SCB.replace(/\n/g, "  "));
    if (a.kind !== "incoming" || b.kind !== "incoming") throw new Error("unread");
    expect(noticeFingerprint("scb", a)).toBe(noticeFingerprint("scb", b));
    expect(noticeFingerprint("scb", a)).toBe(`scb:x9909:2000:477738:${Math.floor(bkk(2026, 12, 1, 13, 42) / 60_000)}`);
  });

  test("another amount, balance, minute or account is another transaction; without balance or time there is none", () => {
    const base = { kind: "incoming" as const, amount: 20_00, accountHint: "X-9909", at: 1_000_000_000_000, balance: 100_00, from: null };
    const f = noticeFingerprint("scb", base);
    expect(noticeFingerprint("scb", { ...base, amount: 20_10 })).not.toBe(f);
    expect(noticeFingerprint("scb", { ...base, balance: 100_10 })).not.toBe(f);
    expect(noticeFingerprint("scb", { ...base, at: base.at + 60_000 })).not.toBe(f);
    expect(noticeFingerprint("scb", { ...base, accountHint: "X-9908" })).not.toBe(f);
    expect(noticeFingerprint("scb", { ...base, balance: null })).toBeNull();
    expect(noticeFingerprint("scb", { ...base, at: null })).toBeNull();
  });
});

describe("who sent the money (SCB names the sender)", () => {
  test("knows the banks by the names SCB writes", () => {
    expect(senderBankCode("กสิกรไทย")).toBe("kbank");
    expect(senderBankCode("ธนาคารไทยพาณิชย์")).toBe("scb");
    expect(senderBankCode("กรุงไทย")).toBe("ktb");
    expect(senderBankCode("กรุงเทพ")).toBe("bbl");
    expect(senderBankCode("กรุงศรีอยุธยา")).toBe("bay");
    expect(senderBankCode("ทหารไทยธนชาต")).toBe("ttb");
    expect(senderBankCode("ออมสิน")).toBe("gsb");
    expect(senderBankCode("พร้อมเพย์")).toBeNull();
  });

  test("the sender must be the member's linked account: same bank, same last four digits", () => {
    const from = { name: "นาย เสกสรร ให", account: "X-5876", bank: "กสิกรไทย" };
    expect(senderMatches(from, { bankCode: "kbank", bankAccount: "0123455876" })).toBe(true);
    expect(senderMatches(from, { bankCode: "scb", bankAccount: "0123455876" })).toBe(false);
    expect(senderMatches(from, { bankCode: "kbank", bankAccount: "0123455877" })).toBe(false);
    expect(senderMatches(from, { bankCode: null, bankAccount: null })).toBe(false);
    expect(senderMatches({ name: "พร้อมเพย์", account: "", bank: "" }, { bankCode: "kbank", bankAccount: "0123455876" })).toBe(false);
    // KBank says nothing about the sender: nothing to compare
    expect(senderMatches(null, { bankCode: "kbank", bankAccount: "0123455876" })).toBeNull();
  });
});

describe("matching a notice to a deposit", () => {
  const T = 1_800_000_000_000;
  const MIN = 60_000;
  const dep = (over: Partial<DepositCandidate>): DepositCandidate => ({
    id: 1,
    amount: 500_30,
    status: "awaiting",
    createdAt: T - 5 * MIN,
    expiresAt: T + 10 * MIN,
    slot: true,
    noticeId: null,
    ...over,
  });
  const at = (ms: number) => ({ amount: 500_30, at: ms });

  test("one open deposit with the exact amount, paid in its time: credit it", () => {
    expect(decideMatch(at(T), [dep({})])).toEqual({ action: "credit", depositId: 1, late: false });
    expect(decideMatch(at(T), [dep({ status: "pending" })])).toEqual({ action: "credit", depositId: 1, late: false });
    // the notification may come a few minutes after the deadline
    expect(decideMatch(at(T + 14 * MIN), [dep({})])).toEqual({ action: "credit", depositId: 1, late: false });
  });

  test("two open deposits with the same amount: nobody is guessed", () => {
    expect(decideMatch(at(T), [dep({ id: 1 }), dep({ id: 2 })])).toEqual({ action: "review", reason: "ambiguous", depositId: 1 });
  });

  test("already credited by staff from the slip: linked, never credited again", () => {
    expect(decideMatch(at(T), [dep({ status: "approved" })])).toEqual({ action: "link", depositId: 1 });
  });

  test("a second payment for a deposit that already has its money: double payment", () => {
    expect(decideMatch(at(T), [dep({ status: "approved", noticeId: 9 })])).toEqual({ action: "review", reason: "double_payment", depositId: 1 });
  });

  test("paid up to 30 minutes after the deposit expired, amount still held: credit it late", () => {
    const expired = dep({ status: "expired", expiresAt: T - 20 * MIN, createdAt: T - 35 * MIN });
    expect(decideMatch(at(T), [expired])).toEqual({ action: "credit", depositId: 1, late: true });
    expect(decideMatch(at(T + 11 * MIN), [expired])).toEqual({ action: "review", reason: "late_payment", depositId: 1 });
  });

  test("late, but the amount was already handed to someone else meanwhile: review", () => {
    const old = dep({ id: 1, status: "expired", expiresAt: T - 20 * MIN, createdAt: T - 35 * MIN });
    const released = dep({ id: 1, status: "expired", expiresAt: T - 20 * MIN, createdAt: T - 35 * MIN, slot: false });
    expect(decideMatch(at(T), [released])).toEqual({ action: "review", reason: "late_payment", depositId: 1 });
    expect(decideMatch(at(T), [old, dep({ id: 2, status: "expired", createdAt: T - 10 * MIN, expiresAt: T - 1 * MIN, slot: false })])).toEqual({
      action: "review",
      reason: "ambiguous",
      depositId: 1,
    });
  });

  test("rejected by staff, then the money came: review", () => {
    expect(decideMatch(at(T), [dep({ status: "rejected", slot: false })])).toEqual({ action: "review", reason: "late_payment", depositId: 1 });
  });

  test("money that came before the deposit was made is never its payment", () => {
    expect(decideMatch(at(T), [dep({ createdAt: T + 5 * MIN })])).toEqual({ action: "review", reason: "before_deposit", depositId: 1 });
  });

  test("paid the round amount without the satang, or another amount: review with the nearest deposit", () => {
    expect(decideMatch({ amount: 500_00, at: T }, [dep({})])).toEqual({ action: "review", reason: "round_amount", depositId: 1 });
    expect(decideMatch({ amount: 502_00, at: T }, [dep({})])).toEqual({ action: "review", reason: "amount_mismatch", depositId: 1 });
    expect(decideMatch({ amount: 900_00, at: T }, [dep({})])).toEqual({ action: "review", reason: "no_deposit", depositId: null });
    expect(decideMatch(at(T), [])).toEqual({ action: "review", reason: "no_deposit", depositId: null });
  });
});

describe("binding a bank account to the bank's LINE account", () => {
  const mid = "u0123456789abcdef0123456789abcdef";
  test("SCB and KBank deposit accounts can be bound to a LINE contact", () => {
    expect(bindingProblem("deposit", "scb", { source: "scb", mid })).toBeNull();
    expect(bindingProblem("deposit", "kbank", { source: "kbank", mid })).toBeNull();
    expect(bindingProblem("deposit", "scb", { source: null, mid: null })).toBeNull();
  });

  test("the notification format must be the account's own bank, a deposit account, and a real contact", () => {
    expect(bindingProblem("deposit", "scb", { source: "kbank", mid })).toBe("source");
    expect(bindingProblem("deposit", "ktb", { source: "ktb", mid })).toBe("source");
    expect(bindingProblem("withdraw", "scb", { source: "scb", mid })).toBe("source");
    expect(bindingProblem("deposit", "scb", { source: "scb", mid: null })).toBe("mid");
    expect(bindingProblem("deposit", "scb", { source: "scb", mid: "not-a-mid" })).toBe("mid");
  });
});
