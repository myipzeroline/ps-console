import "server-only";
import { randomInt } from "node:crypto";
import { CHANCE_TOTAL, affordableSlot, pickPrize } from "@/domain/activities";
import { dayKey, dayStartMs } from "@/core/rules/time";
import { q1, run, tx } from "@/server/db";
import { isBlocked, memberIdentity } from "./blocklist";
import { movePoints } from "./points";
import { getSetting } from "./settings";
import { move } from "./wallet";

/**
 * The lucky wheel (rules in src/domain/activities.ts), as the member site plays it
 * (../pussymobi/src/server/activities.ts). The server draws every result; the screen only shows it.
 * Points are taken and credit paid in one transaction, under a lock on the member's point balance, so
 * limits hold even when a member taps twice. The credit lands in the website wallet; the caller (or
 * the scheduler's sweep) pushes it into the game.
 */

export type PlayError = "off" | "points" | "limit" | "budget" | "blocked" | "notReady";

class Refusal extends Error {
  constructor(readonly code: PlayError) {
    super(code);
  }
}

const NOT_MIGRATED = new Set([1146, 1054]);
const notMigrated = (error: unknown) => NOT_MIGRATED.has((error as { errno?: number }).errno ?? 0);

/** Lock the member's point balance for this transaction and read it (0 when they never had points). */
async function lockPoints(userId: number): Promise<number> {
  const row = await q1<{ points: number }>("SELECT points FROM member_points WHERE user_id = ? FOR UPDATE", userId);
  return Number(row?.points ?? 0);
}

/** Credit won: into the main wallet as a "game" transaction, with its turnover requirement. */
async function payCredit(userId: number, amount: number, turnoverX: number, ref: string, note: string, now: number) {
  if (amount <= 0) return;
  await move(userId, "balance", amount, "game", { ref, note, now });
  if (turnoverX > 0) await run("UPDATE users SET turnover_required = turnover_required + ? WHERE id = ?", amount * turnoverX, userId);
}

async function refuseBlocked(userId: number) {
  const who = await memberIdentity(userId);
  if (!who) throw new Refusal("blocked");
  if (await isBlocked(who)) throw new Refusal("blocked");
}

/* ---------- lucky wheel ---------- */

export type SpinResult = { ok: true; slot: number; prize: number; points: number; spinsLeft: number | null } | { ok: false; error: PlayError };

export async function spinWheel(userId: number, now = Date.now()): Promise<SpinResult> {
  const { wheel } = await getSetting("activities");
  if (!wheel.enabled) return { ok: false, error: "off" };
  try {
    await refuseBlocked(userId);
    const today = dayStartMs(dayKey(now));
    let remaining: number | null = null;
    if (wheel.dailyBudget > 0) {
      const paid = await q1<{ s: number | null }>("SELECT SUM(prize) AS s FROM wheel_spins WHERE created_at >= ?", today);
      remaining = wheel.dailyBudget - Number(paid?.s ?? 0);
      if (remaining <= 0) return { ok: false, error: "budget" };
    }
    const slot = affordableSlot(wheel.prizes, pickPrize(wheel.prizes, randomInt(0, CHANCE_TOTAL)), remaining);
    const prize = wheel.prizes[slot].amount;
    return await tx(async () => {
      if ((await lockPoints(userId)) < wheel.cost) throw new Refusal("points");
      let spinsLeft: number | null = null;
      if (wheel.dailyLimit > 0) {
        const done = Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM wheel_spins WHERE user_id = ? AND created_at >= ?", userId, today))?.n ?? 0);
        if (done >= wheel.dailyLimit) throw new Refusal("limit");
        spinsLeft = wheel.dailyLimit - done - 1;
      }
      const id = (await run("INSERT INTO wheel_spins (user_id, cost, slot, prize, created_at) VALUES (?, ?, ?, ?, ?)", userId, wheel.cost, slot, prize, now))
        .lastId;
      const ref = `WH${String(id).padStart(6, "0")}`;
      const points = await movePoints(userId, -wheel.cost, "wheel", { ref, now });
      await payCredit(userId, prize, wheel.turnoverX, ref, "วงล้อนำโชค", now);
      return { ok: true as const, slot, prize, points, spinsLeft };
    });
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, error: error.code };
    if (notMigrated(error)) return { ok: false, error: "notReady" };
    throw error;
  }
}
