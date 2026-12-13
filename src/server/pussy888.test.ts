import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { creditsToSatang, getOrder, getUser, hundredths, movable, newOrderId, playerDays, pussy888Config, satangToCredits, setPussy888Transport, setScore, signOf } from "./pussy888";

const ENV = { PUSSY888_AGENT: "agent01", PUSSY888_AUTHCODE: "AUTHCODE01", PUSSY888_SECRET_KEY: "SECRETKEY01" };

describe("pussy888 basics", () => {
  test("the signature is md5 of authcode + key + time + secret, lower-cased in, upper-cased out", () => {
    // Worked out independently with Python's hashlib for the same inputs.
    expect(signOf("AUTHCODE01", "th123", 1_700_000_000_000, "SECRETKEY01")).toBe("9582C48BDC5382420F3CA45226B65C21");
  });

  test("amounts with two decimals read as whole hundredths", () => {
    expect(hundredths("4930.12")).toBe(493012);
    expect(hundredths("1,000.5")).toBe(100050);
    expect(hundredths(" ")).toBe(0);
    expect(hundredths("abc")).toBeNull();
  });

  test("at 10 baht a credit, ฿100 of website money is 10 credits in the game, and back", () => {
    expect(satangToCredits(100_00, 10)).toBe("10.00");
    expect(satangToCredits(-100_00, 10)).toBe("-10.00");
    expect(satangToCredits(1_50, 10)).toBe("0.15");
    expect(creditsToSatang("10.00", 10)).toBe(100_00);
    expect(creditsToSatang("12.34", 10)).toBe(123_40);
    expect(creditsToSatang("-0.01", 10)).toBe(-10);
    // A single satang cannot be sent: the smallest step is a hundredth of a credit, 10 satang.
    expect(() => satangToCredits(1_05, 10)).toThrow(RangeError);
    expect(satangToCredits(100_00, 1)).toBe("100.00");
  });

  test("only whole hundredths of a credit move: the rest stays behind", () => {
    expect(movable(100_00)).toBe(100_00);
    expect(movable(5_25)).toBe(5_20);
    expect(movable(9)).toBe(0);
  });

  test("order ids are UUID version 7 in 32 letters and digits: unique, in time order, within pussy888's 50 characters", () => {
    const ids = Array.from({ length: 200 }, () => newOrderId());
    expect(new Set(ids).size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{12}7[0-9a-f]{3}[89ab][0-9a-f]{15}$/);
    const now = Date.now();
    expect(Math.abs(parseInt(ids[0].slice(0, 12), 16) - now)).toBeLessThan(60_000);
  });

  test("configuration needs agent, authcode and secret; urls default to the documented hosts", () => {
    expect(pussy888Config({})).toBeNull();
    expect(pussy888Config(ENV)).toMatchObject({ agent: "agent01", actionUser: "agent01", apiUrl: "http://api.pussy888.com/", api2Url: "http://api2.pussy888.com/", bahtPerCredit: 10 });
    expect(pussy888Config({ ...ENV, PUSSY888_API_URL: "https://x.test" })?.apiUrl).toBe("https://x.test/");
  });

  test("the credit rate must be a whole number of baht, or nothing runs", () => {
    expect(pussy888Config({ ...ENV, PUSSY888_BAHT_PER_CREDIT: "1" })?.bahtPerCredit).toBe(1);
    expect(pussy888Config({ ...ENV, PUSSY888_BAHT_PER_CREDIT: "2.5" })).toBeNull();
    expect(pussy888Config({ ...ENV, PUSSY888_BAHT_PER_CREDIT: "0" })).toBeNull();
    expect(pussy888Config({ ...ENV, PUSSY888_BAHT_PER_CREDIT: "ten" })).toBeNull();
  });
});

describe("pussy888 calls", () => {
  let calls: { url: string; body: URLSearchParams }[];
  let answer: (url: string) => { status: number; text: string } | Error;
  let restore: () => void;

  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    calls = [];
    restore = setPussy888Transport(async (url, body) => {
      calls.push({ url, body });
      const a = answer(url);
      if (a instanceof Error) throw a;
      return a;
    });
  });
  afterEach(() => {
    restore();
    vi.unstubAllEnvs();
  });

  const json = (v: unknown) => ({ status: 200, text: JSON.stringify(v) });

  test("setScore signs with the player's name and sends credits (฿100 = 10.00)", async () => {
    answer = () => json({ acc: "th123", code: 1, money: "15.00", msg: "success ", success: true });
    const r = await setScore("th123", 100_00, "pmORDER1", "10.0.0.1");
    expect(r).toEqual({ status: "done", balance: 150_00, code: 1, message: "success" });
    const { url, body } = calls[0];
    expect(url).toBe("http://api.pussy888.com/ashx/account/setScore.ashx");
    expect(body.get("action")).toBe("setServerScore");
    expect(body.get("scoreNum")).toBe("10.00");
    expect(body.get("orderid")).toBe("pmORDER1");
    expect(body.get("ActionUser")).toBe("agent01");
    expect(body.get("sign")).toBe(signOf("AUTHCODE01", "th123", Number(body.get("time")), "SECRETKEY01"));
  });

  test("a refusal pussy888 names is a failure; anything unclear is unknown and must be looked up", async () => {
    answer = () => json({ code: -7, msg: "in game", success: false });
    expect(await setScore("th123", -10_00, "o1")).toMatchObject({ status: "failed", reason: "inGame" });
    answer = () => json({ code: -8, msg: "no money", success: false });
    expect(await setScore("th123", -10_00, "o2")).toMatchObject({ status: "failed", reason: "insufficient" });
    answer = () => json({ code: -3, msg: "busy", success: false });
    expect(await setScore("th123", 10_00, "o3")).toMatchObject({ status: "unknown", code: -3 });
    answer = () => json({ code: -1, msg: "order exists", success: false });
    expect(await setScore("th123", 10_00, "o4")).toMatchObject({ status: "unknown", code: -1 });
    answer = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });
    expect(await setScore("th123", 10_00, "o5")).toMatchObject({ status: "unknown" });
    answer = () => ({ status: 502, text: "bad gateway" });
    expect(await setScore("th123", 10_00, "o6")).toMatchObject({ status: "unknown" });
    answer = () => ({ status: 200, text: "<html>" });
    expect(await setScore("th123", 10_00, "o7")).toMatchObject({ status: "unknown" });
  });

  test("getUser reads the balance and tells a missing account from an error", async () => {
    answer = () => json({ Account: "th123", Agent: "agent01", MoneyNum: "12.50", Status: 1, GameID: -1, TableID: -1, success: true });
    expect(await getUser("th123")).toMatchObject({ username: "th123", balance: 125_00, credits: 12_50, active: true, inGame: false });
    answer = () => json({ code: -1, msg: "no this account ..", success: false, type: 2 });
    expect(await getUser("th404")).toBeNull();
    answer = () => json({ code: -2, msg: "sign error", success: false });
    await expect(getUser("th123")).rejects.toThrow("sign error");
  });

  test("getOrder signs with the order id and asks api2", async () => {
    answer = () => json({ Account: "agent01", AfterNum: "9", C_DateTime: "2018-06-20 10:29:22.777", OrderId: "o1", ScoreNum: "-1", UserName: "th123", code: 1, success: true });
    expect(await getOrder("o1")).toEqual({ exists: true, username: "th123", amount: -10_00, after: 90_00, at: "2018-06-20 10:29:22.777" });
    const { url, body } = calls[0];
    expect(url).toBe("http://api2.pussy888.com/ashx/getOrder.ashx");
    expect(body.get("sign")).toBe(signOf("AUTHCODE01", "o1", Number(body.get("time")), "SECRETKEY01"));
    answer = () => json({ Account: "", AfterNum: "0", C_DateTime: "", OrderId: "o2", ScoreNum: "0", UserName: "", code: 0, success: false });
    expect((await getOrder("o2")).exists).toBe(false);
  });

  test("the daily report turns press and win (credits) into bets and the house result in baht", async () => {
    answer = () => json({ msg: "ok", results: [{ mydate: "2026-12-10 ", press: "150", win: "-20.05", username: "th123" }], success: true });
    expect(await playerDays("th123", "2026-12-10", "2026-12-11")).toEqual([{ day: "2026-12-10", bets: 1500_00, houseWin: -200_50 }]);
    expect(calls[0].body.get("sDate")).toBe("2026-12-10 00:00:00");
    expect(calls[0].body.get("eDate")).toBe("2026-12-11 23:59:59");
  });
});
