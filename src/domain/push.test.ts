import { describe, expect, test } from "vitest";
import { audienceKey, BROADCAST_LINKS, broadcastMessage, cleanBroadcast, parseAudience, pushLang, pushMessage, pushRetryDelay } from "./push";

describe("what a member's phone says", () => {
  test("money in, with the bonus when there is one, opening the home page to play", () => {
    expect(pushMessage("deposit_ok", { amount: 150000, bonus: 0 }, "th")).toEqual({
      title: "เงินเข้าแล้ว ฿1,500",
      body: "ยอดฝากเข้าเกม pussy888 แล้ว เล่นได้เลย",
      url: "/",
      tag: "deposit",
    });
    expect(pushMessage("deposit_ok", { amount: 50050, bonus: 15000 }, "th").body).toBe("ยอดฝากเข้าเกม pussy888 แล้ว พร้อมโบนัส ฿150 เล่นได้เลย");
    expect(pushMessage("deposit_ok", { amount: 50050 }, "th").title).toBe("เงินเข้าแล้ว ฿500.50");
  });

  test("withdrawals paid or turned down, and deposits turned down, open the wallet in the member's language", () => {
    expect(pushMessage("withdraw_ok", { amount: 200000 }, "en")).toMatchObject({ title: "Withdrawal paid: ฿2,000", url: "/en/wallet" });
    expect(pushMessage("withdraw_no", { amount: 200000 }, "lo").url).toBe("/lo/wallet");
    expect(pushMessage("deposit_no", { amount: 30000 }, "km").url).toBe("/km/wallet");
    for (const lang of ["th", "en", "km", "lo"] as const)
      for (const kind of ["deposit_ok", "deposit_no", "withdraw_ok", "withdraw_no"] as const) {
        const m = pushMessage(kind, { amount: 100 }, lang);
        expect(m.title.length, `${kind} ${lang}`).toBeGreaterThan(3);
        expect(m.body.length, `${kind} ${lang}`).toBeGreaterThan(3);
        expect(m.title + m.body).not.toMatch(/[{}]/);
      }
  });

  test("a device saved in a language the site doesn't have gets Thai", () => {
    expect(pushLang("my")).toBe("th");
    expect(pushLang("lo")).toBe("lo");
    expect(pushLang(null)).toBe("th");
  });
});

describe("who a broadcast goes to", () => {
  test("everyone with notifications on, or members away at least some days", () => {
    expect(parseAudience("all")).toEqual({ kind: "all" });
    expect(parseAudience("away:14")).toEqual({ kind: "away", days: 14 });
    expect(audienceKey({ kind: "away", days: 7 })).toBe("away:7");
    for (const bad of ["away:0", "away:-3", "away:x", "away:400", "everyone", ""]) expect(parseAudience(bad), bad).toBeNull();
  });
});

describe("a broadcast staff write", () => {
  const input = {
    texts: { th: { title: "  โปรใหม่  ", body: "ฝากวันนี้รับโบนัส 20%\n" }, en: { title: "", body: "" }, my: { title: "x", body: "y" } },
    link: "/promotions",
    audience: "away:14",
  };

  test("keeps the Thai text (required), languages with both lines, one of the site's own pages, and the audience", () => {
    expect(cleanBroadcast(input)).toEqual({
      ok: true,
      texts: { th: { title: "โปรใหม่", body: "ฝากวันนี้รับโบนัส 20%" } },
      link: "/promotions",
      audience: { kind: "away", days: 14 },
    });
  });

  test("refuses one without Thai, a page outside the list, or an unknown audience", () => {
    expect(cleanBroadcast({ ...input, texts: { en: { title: "a", body: "b" } } })).toEqual({ ok: false, error: "text" });
    expect(cleanBroadcast({ ...input, link: "https://evil.example" })).toEqual({ ok: false, error: "link" });
    expect(cleanBroadcast({ ...input, audience: "vip" })).toEqual({ ok: false, error: "audience" });
    expect(BROADCAST_LINKS).toContain("/");
  });

  test("cuts lines to what a phone shows", () => {
    const r = cleanBroadcast({ ...input, texts: { th: { title: "ก".repeat(200), body: "ข".repeat(500) } } });
    expect(r.ok && [r.texts.th!.title.length, r.texts.th!.body.length]).toEqual([60, 180]);
  });
});

test("a broadcast reaches each device in its language, Thai where that one was left empty, on the page in that language", () => {
  const texts = { th: { title: "โปรใหม่", body: "รับโบนัส" }, en: { title: "New deal", body: "Get a bonus" } };
  expect(broadcastMessage(3, texts, "/wallet#deposit", "lo")).toEqual({ title: "โปรใหม่", body: "รับโบนัส", url: "/lo/wallet#deposit", tag: "b3" });
  expect(broadcastMessage(3, texts, "/#activities", "en")).toEqual({ title: "New deal", body: "Get a bonus", url: "/en#activities", tag: "b3" });
  expect(broadcastMessage(3, texts, "/#activities", "th").url).toBe("/#activities");
});

test("a message the push service won't take now waits longer each time", () => {
  expect(pushRetryDelay(1)).toBeLessThan(pushRetryDelay(3));
  expect(pushRetryDelay(20)).toBeLessThanOrEqual(60 * 60_000);
});
