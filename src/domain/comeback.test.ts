import { describe, expect, test } from "vitest";
import { awayDaysOf, isComeback } from "./comeback";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 14, 5);

describe("members coming back (promotions for members who haven't deposited in a while)", () => {
  test("a promotion with no days set is for everyone, depositors or not", () => {
    expect(isComeback(null, now, 0)).toBe(true);
    expect(isComeback(now - DAY, now, 0)).toBe(true);
  });

  test("a member who never deposited is new, not coming back", () => {
    expect(isComeback(null, now, 14)).toBe(false);
  });

  test("counts from the last deposit: the full number of days must have passed", () => {
    expect(isComeback(now - 14 * DAY, now, 14)).toBe(true);
    expect(isComeback(now - 14 * DAY + 1, now, 14)).toBe(false);
    expect(isComeback(now - 30 * DAY, now, 14)).toBe(true);
  });

  test("days away, whole days since the last deposit (null for a member who never deposited)", () => {
    expect(awayDaysOf(null, now)).toBeNull();
    expect(awayDaysOf(now - 14 * DAY - 5, now)).toBe(14);
    expect(awayDaysOf(now - 3 * 60_000, now)).toBe(0);
  });
});
