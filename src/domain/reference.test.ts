import { describe, expect, test } from "vitest";
import { readReference, requestRef } from "./reference";

describe("reading a reference staff paste into the lookup", () => {
  test("the statement's names for a deposit and a withdrawal", () => {
    expect(requestRef("DP", 7)).toBe("DP000007");
    expect(requestRef("WD", 1234567)).toBe("WD1234567");
  });

  test("a UUID either way finds the record stored either way; it is no deposit or withdrawal number", () => {
    const id = "0193c2a1-5b7e-7f3a-9c1d-2e4f6a8b0c1d";
    expect(readReference(` ${id.toUpperCase()} `)).toEqual({
      query: id.toUpperCase(),
      forms: [id, "0193c2a15b7e7f3a9c1d2e4f6a8b0c1d"],
      refs: [id, "0193c2a15b7e7f3a9c1d2e4f6a8b0c1d"],
      deposit: null,
      withdrawal: null,
    });
  });

  test("DP and WD numbers, however typed, open that request and the lines written for it", () => {
    expect(readReference("dp123")).toMatchObject({ deposit: 123, withdrawal: null, refs: ["DP000123"] });
    expect(readReference(" WD000045 ")).toMatchObject({ query: "WD000045", deposit: null, withdrawal: 45, refs: ["WD000045"] });
  });

  test("an order id from before UUIDs is looked up as it is", () => {
    expect(readReference("pmmxk2wthd99a07ece96")).toEqual({
      query: "pmmxk2wthd99a07ece96",
      forms: ["pmmxk2wthd99a07ece96"],
      refs: ["pmmxk2wthd99a07ece96"],
      deposit: null,
      withdrawal: null,
    });
  });

  test("nothing typed is nothing to look up; a long paste is cut to what a reference can be", () => {
    expect(readReference("   ").query).toBe("");
    expect(readReference("x".repeat(200)).query).toHaveLength(80);
  });
});
