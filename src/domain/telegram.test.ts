import { describe, expect, test } from "vitest";
import { GIVE_UP_AFTER, creditedText, escapeHtml, isBotToken, isChatId, retryDelay, reviewText, staffText } from "./telegram";

const at = Date.UTC(2026, 11, 1, 6, 42, 31); // 13:42:31 in Bangkok

describe("Telegram settings", () => {
  test("knows a bot token and a chat id when it sees one", () => {
    expect(isBotToken("123456789:TEST_token_not_real_0000000000000000")).toBe(true);
    expect(isBotToken("123456789:short")).toBe(false);
    expect(isBotToken("bot123:TEST_token_not_real_0000000000000000")).toBe(false);
    expect(isChatId("-1001234567890")).toBe(true);
    expect(isChatId("123456789")).toBe(true);
    expect(isChatId("@pussymobi_deposits")).toBe(true);
    expect(isChatId("12")).toBe(false);
    expect(isChatId("https://t.me/x")).toBe(false);
  });
});

describe("messages", () => {
  test("text is escaped for Telegram's HTML", () => {
    expect(escapeHtml(`<b>"A&B"</b>`)).toBe("&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;");
  });

  test("a credited deposit: who, how much, which account, when", () => {
    const text = creditedText({
      depositId: 123,
      amount: 500_30,
      bonus: 50_00,
      phone: "0812344521",
      member: "สมชาย <ใจดี>",
      account: { bank: "scb", hint: "X-9909", name: "บจก. พุซซี่" },
      bankAt: Date.UTC(2026, 11, 1, 6, 42),
      creditedAt: at,
      late: false,
    });
    expect(text).toContain("✅");
    expect(text).toContain("#DP000123");
    expect(text).toContain("฿500.30");
    expect(text).toContain("081-xxx-4521");
    expect(text).toContain("สมชาย &lt;ใจดี&gt;");
    expect(text).toContain("SCB X-9909");
    expect(text).toContain("13:42");
    expect(text).toContain("฿50.00");
    expect(text).not.toContain("0812344521");
  });

  test("a late one says so", () => {
    const text = creditedText({
      depositId: 1,
      amount: 100_10,
      bonus: 0,
      phone: null,
      member: "",
      account: { bank: "kbank", hint: "xxx-x-x4587-x", name: "" },
      bankAt: null,
      creditedAt: at,
      late: true,
    });
    expect(text).toContain("หมดเวลา");
    expect(text).not.toContain("โบนัส");
  });

  test("money for staff to check: the reason, the money, the sender and the likely deposit", () => {
    const text = reviewText({
      reason: "round_amount",
      amount: 500_00,
      account: { bank: "scb", hint: "X-9909", name: "" },
      bankAt: Date.UTC(2026, 11, 1, 6, 42),
      from: { name: "นาย เสกสรร ให", account: "X-5876", bank: "กสิกรไทย" },
      suggested: { depositId: 123, amount: 500_30, phone: "0812344521" },
    });
    expect(text).toContain("⚠️");
    expect(text).toContain("ทศนิยม");
    expect(text).toContain("฿500.00");
    expect(text).toContain("นาย เสกสรร ให X-5876 กสิกรไทย");
    expect(text).toContain("#DP000123");
  });

  test("what staff did, with their reason", () => {
    const text = staffText({ action: "link", staff: "แอดมิน A", amount: 500_00, depositId: 123, reason: "ลูกค้าโอนยอดเต็ม" });
    expect(text).toContain("แอดมิน A");
    expect(text).toContain("#DP000123");
    expect(text).toContain("ลูกค้าโอนยอดเต็ม");
    expect(staffText({ action: "dismiss", staff: "B", amount: 10_00, depositId: null, reason: "คืนเงินแล้ว" })).toContain("คืนเงินแล้ว");
  });
});

describe("sending again after a failure", () => {
  test("waits longer each time, at most ten minutes, then gives up", () => {
    expect(retryDelay(1)).toBe(5_000);
    expect(retryDelay(2)).toBeGreaterThan(retryDelay(1));
    expect(retryDelay(50)).toBe(10 * 60_000);
    expect(GIVE_UP_AFTER).toBeGreaterThan(5);
  });
});
