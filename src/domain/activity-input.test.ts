import { describe, expect, test } from "vitest";
import { DEFAULT_ACTIVITIES } from "./activities";
import { activityProblem, readActivity } from "./activity-input";

describe("one activity's settings as sent by the page", () => {
  test("reads only the activity asked for, and nothing for an unknown one", () => {
    expect(readActivity("wheel", DEFAULT_ACTIVITIES.wheel)).toEqual({ kind: "wheel", value: DEFAULT_ACTIVITIES.wheel });
    expect(readActivity("shop", DEFAULT_ACTIVITIES.shop)).toEqual({ kind: "shop", value: DEFAULT_ACTIVITIES.shop });
    expect(readActivity("checkin", DEFAULT_ACTIVITIES.checkin)).toEqual({ kind: "checkin", value: DEFAULT_ACTIVITIES.checkin });
    expect(readActivity("points", {})).toBeNull();
    expect(readActivity("toString", {})).toBeNull();
    expect(readActivity("wheel", null)).toBeNull();
  });

  test("drops fields it does not know, and the lottery guess game that is gone", () => {
    expect(readActivity("wheel", { ...DEFAULT_ACTIVITIES.wheel, extra: 1 })?.value).toEqual(DEFAULT_ACTIVITIES.wheel);
    expect(readActivity("guess", { enabled: true })).toBeNull();
  });

  test("a deposit condition stays on unless switched off outright", () => {
    const old = { ...DEFAULT_ACTIVITIES.checkin, requireDeposit: undefined };
    expect(readActivity("checkin", old)?.value).toMatchObject({ requireDeposit: true });
    expect(readActivity("shop", { ...DEFAULT_ACTIVITIES.shop, requireDeposit: false })?.value).toMatchObject({ requireDeposit: false });
  });

  test("names what is wrong with that activity only", () => {
    expect(activityProblem(readActivity("wheel", { ...DEFAULT_ACTIVITIES.wheel, cost: 0 })!)).toBe("cost");
    expect(activityProblem(readActivity("shop", { ...DEFAULT_ACTIVITIES.shop, enabled: true, items: [] })!)).toBe("empty");
    expect(activityProblem(readActivity("checkin", DEFAULT_ACTIVITIES.checkin)!)).toBeNull();
  });
});
