import { describe, expect, test } from "vitest";
import { BANKS, DEFAULT_BANK_LIST, bankList, memberBanks, moveInBankList, setBankOn } from "./banks";

const EARLIER = ["kbank", "scb", "bbl", "ktb", "bay", "ttb", "gsb", "baac", "kkp", "cimb", "uob", "lhb", "ghb"];

describe("bank list", () => {
  test("knows every bank that has a logo; the 13 earlier ones are on by default", () => {
    expect(BANKS.map((b) => b.code)).toEqual([...EARLIER, "icbc", "tisco", "ibank", "tcrb", "citi", "hsbc"]);
    expect(memberBanks(DEFAULT_BANK_LIST)).toEqual(EARLIER);
  });

  test("follows the stored order; banks it does not mention follow in list order", () => {
    const list = bankList({ on: ["scb", "kbank"], order: ["scb", "ttb"] });
    expect(list.slice(0, 3).map((b) => b.code)).toEqual(["scb", "ttb", "kbank"]);
    expect(list.find((b) => b.code === "ttb")?.on).toBe(false);
    expect(list.find((b) => b.code === "scb")?.on).toBe(true);
    expect(list).toHaveLength(BANKS.length);
    expect(memberBanks({ on: ["kbank", "scb"], order: ["scb"] })).toEqual(["scb", "kbank"]);
  });

  test("ignores unknown and repeated codes in a stored setting", () => {
    expect(
      bankList({ on: ["nope"], order: ["nope", "scb", "scb"] })
        .slice(0, 2)
        .map((b) => b.code),
    ).toEqual(["scb", "kbank"]);
    expect(memberBanks({ on: ["nope"], order: [] })).toEqual([]);
  });

  test("moves a bank one step and stops at the ends", () => {
    expect(moveInBankList(DEFAULT_BANK_LIST, "scb", -1)?.slice(0, 2)).toEqual(["scb", "kbank"]);
    expect(moveInBankList(DEFAULT_BANK_LIST, "kbank", 1)?.slice(0, 2)).toEqual(["scb", "kbank"]);
    expect(moveInBankList(DEFAULT_BANK_LIST, "kbank", -1)).toEqual(BANKS.map((b) => b.code));
    expect(moveInBankList(DEFAULT_BANK_LIST, "hsbc", 1)?.at(-1)).toBe("hsbc");
    expect(moveInBankList(DEFAULT_BANK_LIST, "nope", 1)).toBeNull();
  });

  test("switches a bank on or off", () => {
    expect(setBankOn(DEFAULT_BANK_LIST, "icbc", true)).toEqual([...EARLIER, "icbc"]);
    expect(setBankOn(DEFAULT_BANK_LIST, "kbank", false)).toEqual(EARLIER.slice(1));
    expect(setBankOn(DEFAULT_BANK_LIST, "kbank", true)).toEqual(EARLIER);
    expect(setBankOn(DEFAULT_BANK_LIST, "nope", true)).toBeNull();
  });
});
