import { describe, expect, test } from "vitest";
import { baselineAverages, monotonePath, rollingHours, shareLabel, sharePercents } from "./flow";

describe("smooth lines that never invent values", () => {
  const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

  test("passes through every point", () => {
    const pts = [
      { x: 0, y: 50 },
      { x: 10, y: 20 },
      { x: 20, y: 40 },
    ];
    const d = monotonePath(pts);
    expect(d.startsWith("M0,50")).toBe(true);
    expect(d).toContain("10,20");
    expect(d.endsWith("20,40")).toBe(true);
  });

  test("a flat run stays flat: no control point leaves the range of its neighbours", () => {
    const pts = [
      { x: 0, y: 80 },
      { x: 10, y: 80 },
      { x: 20, y: 10 },
      { x: 30, y: 10 },
    ];
    const ys = numbers(monotonePath(pts)).filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(80);
  });

  test("one point is a dot's start, two points a straight line, none nothing", () => {
    expect(monotonePath([{ x: 5, y: 5 }])).toBe("M5,5");
    expect(
      monotonePath([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toBe("M0,0L10,10");
    expect(monotonePath([])).toBe("");
  });
});

describe("shares that add up", () => {
  test("whole percentages summing to exactly 100, largest remainders rounded up", () => {
    expect(sharePercents([2899, 21])).toEqual([99, 1]);
    expect(sharePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(sharePercents([2896, 24, 1327, 0])).toEqual([68, 1, 31, 0]);
    expect(sharePercents([0, 0])).toEqual([0, 0]);
  });

  test("a part above zero never shows as 0% beside a 100%", () => {
    expect(sharePercents([100_000, 1])).toEqual([99, 1]);
  });
});

describe("what usually happens: averages of the days before", () => {
  test("each value against the mean of the 7 before it; not enough history gives null", () => {
    const history = [10, 10, 10, 10, 10, 10, 10];
    expect(baselineAverages([20, 30], history)).toEqual([10, (10 * 6 + 20) / 7]);
    expect(baselineAverages([5], [1, 2])).toEqual([null]);
  });
});

describe("the last 24 hours across midnight", () => {
  test("takes yesterday's late hours and today's up to the current hour, each with its 7-day hour average", () => {
    const day = (v: number) => Array.from({ length: 24 }, () => v);
    // eight days of history, then yesterday (2) and today (3)
    const days = [...Array.from({ length: 7 }, () => day(1)), day(2), day(3)];
    const r = rollingHours(days, 9);
    expect(r).toHaveLength(24);
    expect(r[0]).toEqual({ day: 7, hour: 10, value: 2, average: 1 });
    expect(r[13]).toEqual({ day: 7, hour: 23, value: 2, average: 1 });
    expect(r[14]).toEqual({ day: 8, hour: 0, value: 3, average: (6 * 1 + 2) / 7 });
    expect(r[23]).toEqual({ day: 8, hour: 9, value: 3, average: (6 * 1 + 2) / 7 });
  });
});

describe("a part's share as the cards print it", () => {
  test("rounded to a whole percent, a sliver above zero as <1%, all but a sliver as >99%", () => {
    expect([4117, 22, 1816, 0].map((v) => shareLabel(v, 5955))).toEqual(["69%", "<1%", "30%", "0%"]);
    expect([4120, 29].map((v) => shareLabel(v, 4149))).toEqual(["99%", "1%"]);
    expect([996, 4].map((v) => shareLabel(v, 1000))).toEqual([">99%", "<1%"]);
  });

  test("nothing yet is 0%; the whole is 100%", () => {
    expect(shareLabel(0, 0)).toBe("0%");
    expect(shareLabel(5, 5)).toBe("100%");
  });
});
