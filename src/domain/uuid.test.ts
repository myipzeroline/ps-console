import { describe, expect, test } from "vitest";
import { compactUuid, uuidForms, uuidv7 } from "./uuid";

const CANONICAL = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("UUID version 7 references", () => {
  test("the standard form: version 7, the RFC variant, 36 characters", () => {
    for (let i = 0; i < 50; i++) expect(uuidv7()).toMatch(CANONICAL);
  });

  test("its first 48 bits are the time in milliseconds, so references sort by when they were made", () => {
    const now = Date.UTC(2026, 11, 13, 9, 30);
    const id = uuidv7(now, new Uint8Array(10));
    expect(id.replace(/-/g, "").slice(0, 12)).toBe(now.toString(16).padStart(12, "0"));
    expect(id).toBe(`${now.toString(16).padStart(12, "0").slice(0, 8)}-${now.toString(16).padStart(12, "0").slice(8)}-7000-8000-000000000000`);
    const later = [uuidv7(now), uuidv7(now + 1), uuidv7(now + 60_000)];
    expect([...later].sort()).toEqual(later);
  });

  test("no two alike", () => {
    expect(new Set(Array.from({ length: 2000 }, () => uuidv7(1_800_000_000_000))).size).toBe(2000);
  });

  test("the compact form (letters and digits only) for systems that take nothing else", () => {
    const id = uuidv7();
    expect(compactUuid(id)).toBe(id.replace(/-/g, ""));
    expect(compactUuid(id)).toMatch(/^[0-9a-f]{32}$/);
  });

  test("a reference typed either way finds the record stored either way", () => {
    const id = "0193c2a1-5b7e-7f3a-9c1d-2e4f6a8b0c1d";
    expect(uuidForms(id)).toEqual([id, "0193c2a15b7e7f3a9c1d2e4f6a8b0c1d"]);
    expect(uuidForms("0193C2A15B7E7F3A9C1D2E4F6A8B0C1D")).toEqual(["0193c2a15b7e7f3a9c1d2e4f6a8b0c1d", id]);
    expect(uuidForms("pmmxk2wthd99a07ece96")).toEqual(["pmmxk2wthd99a07ece96"]);
    expect(uuidForms("  WD000123 ")).toEqual(["WD000123"]);
  });
});
