import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_ACTIVITIES } from "@/domain/activities";
import { q1, run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { spinWheel } from "./activities";
import { movePoints } from "./points";
import { setSetting } from "./settings";

const now = Date.UTC(2026, 10, 9, 5, 0);

async function member(phone: string, points = 0) {
  const id = (
    await run("INSERT INTO users (phone, password_hash, name, ref_code, created_at) VALUES (?, 'x', 'ทดสอบ', ?, ?)", phone, `R${phone.slice(-6)}`, now)
  ).lastId;
  if (points > 0) await movePoints(id, points, "adjust", { note: "ทดสอบ", now });
  return id;
}

const balance = async (id: number) =>
  (await q1<{ balance: number; turnover_required: number }>("SELECT balance, turnover_required FROM users WHERE id = ?", id))!;
const points = async (id: number) => Number((await q1<{ points: number }>("SELECT points FROM member_points WHERE user_id = ?", id))?.points ?? 0);

describe.skipIf(!hasTestDb)("point activities on MariaDB", () => {
  beforeEach(async () => {
    await resetDb();
  });

  test("a spin takes its points, pays the drawn prize with turnover, and respects the daily limit", async () => {
    // One slot only pays, so the draw is certain.
    await setSetting(
      "activities",
      {
        ...DEFAULT_ACTIVITIES,
        wheel: {
          ...DEFAULT_ACTIVITIES.wheel,
          enabled: true,
          dailyLimit: 1,
          turnoverX: 2,
          prizes: [
            { amount: 0, chance: 0 },
            { amount: 50_00, chance: 10_000 },
          ],
        },
      },
      now,
    );
    const id = await member("0811111111", 25);
    const r = await spinWheel(id, now);
    expect(r).toMatchObject({ ok: true, slot: 1, prize: 50_00, points: 15, spinsLeft: 0 });
    expect(await balance(id)).toEqual({ balance: 50_00, turnover_required: 100_00 });
    expect(await spinWheel(id, now + 1000)).toEqual({ ok: false, error: "limit" });
    expect(await points(id)).toBe(15);
  });

  test("without enough points nothing happens", async () => {
    await setSetting("activities", { ...DEFAULT_ACTIVITIES, wheel: { ...DEFAULT_ACTIVITIES.wheel, enabled: true } }, now);
    const id = await member("0822222222", 3);
    expect(await spinWheel(id, now)).toEqual({ ok: false, error: "points" });
    expect(await points(id)).toBe(3);
  });
});
