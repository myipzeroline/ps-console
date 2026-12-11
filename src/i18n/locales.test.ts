import { describe, expect, test } from "vitest";
import { LOCALES } from "./config";
import en from "./locales/en";
import km from "./locales/km";
import lo from "./locales/lo";
import my from "./locales/my";
import th from "./locales/th";

/**
 * Thai is the source language. Every other dictionary must carry the same keys, no blank text, and
 * the same `{placeholders}` and `[highlight]` markers, or a page would show a raw key, a hole, or
 * an unfilled `{n}`.
 */
const others = { en, lo, my, km } as const;

/** Maps keyed by data. Thai shows the database text, so it leaves them empty. */
const DATA_MAPS = new Set<string>();

type Leaves = Map<string, unknown>;

function leaves(node: unknown, path = "", out: Leaves = new Map()): Leaves {
  if (DATA_MAPS.has(path)) return out;
  if (node !== null && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out);
  } else {
    out.set(path, node);
  }
  return out;
}

/** The parts of a string a translation must keep: `{name}` placeholders and the number of `[...]` highlights. */
function markers(text: string): string {
  const vars = [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
  const highlights = (text.match(/\[[^\]]*\]/g) ?? []).length;
  return `${vars.join(",")}|${highlights}`;
}

/** Every way `other` differs from `source`, one line per key. */
function compare(source: unknown, other: unknown): string[] {
  const a = leaves(source);
  const b = leaves(other);
  const problems: string[] = [];
  for (const [key, value] of a) {
    if (!b.has(key)) problems.push(`missing ${key}`);
    else if (typeof b.get(key) !== "string") problems.push(`not text ${key}`);
    else if (!(b.get(key) as string).trim()) problems.push(`blank ${key}`);
    else if (typeof value === "string" && markers(value) !== markers(b.get(key) as string)) problems.push(`markers differ ${key}`);
  }
  for (const key of b.keys()) if (!a.has(key)) problems.push(`extra ${key}`);
  return problems;
}


describe("the checker", () => {
  test("reports a missing key, a blank value, a dropped placeholder and an extra key", () => {
    const source = { a: { b: "{n} ใบ", c: "ตกลง" }, d: "ปิด" };
    const other = { a: { b: "bills", c: " " }, e: "closed" };
    expect(compare(source, other).sort()).toEqual(["blank a.c", "extra e", "markers differ a.b", "missing d"]);
  });

  test("reports a lost [highlight]", () => {
    const source = { title: "ฝากแรก [20%]" };
    const other = { title: "First deposit 20%" };
    expect(compare(source, other)).toEqual(["markers differ title"]);
  });
});

describe("Thai source", () => {
  test("has no blank text", () => {
    const blank = [...leaves(th)].filter(([, v]) => typeof v !== "string" || !v.trim()).map(([k]) => k);
    expect(blank).toEqual([]);
  });

  test("every supported language has a dictionary", () => {
    expect(LOCALES.filter((l) => l !== "th").sort()).toEqual(Object.keys(others).sort());
  });
});

describe.each(Object.entries(others))("%s dictionary", (_lang, dict) => {
  test("matches the Thai keys, placeholders and highlights", () => {
    expect(compare(th, dict)).toEqual([]);
  });
});
