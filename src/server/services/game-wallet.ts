import "server-only";
import { q, q1, run, tx } from "@/server/db";
import { gameStep, getOrder, getUser, movable, newOrderId, Pussy888Error, setScore, type ScoreOutcome } from "@/server/pussy888";
import { move } from "./wallet";

/**
 * The member's credit lives in their pussy888 account. Money arriving in the website wallet
 * (`users.balance`) is pushed into the game; a withdrawal or a deduction pulls credit back out first.
 *
 * Amounts here are website money (satang); pussy888.ts converts them to game credits (one credit is
 * PUSSY888_BAHT_PER_CREDIT baht). Only whole hundredths of a credit move, so up to gameStep()-1 satang
 * can stay behind in the website wallet.
 *
 * Every transfer is a `game_transfers` row written before pussy888 is called, under a fresh order id:
 *  - push: the website balance is taken (ledger `game_in`, negative) in the same transaction as the row,
 *    so the money is always somewhere. If pussy888 refuses, it is put back (`game_in`, positive).
 *  - pull: nothing moves here until pussy888 says it took the credit; then `game_out` (positive) and
 *    whatever the pull was for (the withdrawal) are written together.
 * An answer that never came ("unknown", or a row left "pending" by a crash) is settled later by
 * `reconcileTransfers`, which asks pussy888 about the order id instead of guessing.
 *
 * Shared with the member site (../pussymobi/src/server/game-wallet.ts): no back-office imports.
 */

export interface TransferRow {
  id: number;
  order_id: string;
  user_id: number;
  username: string;
  amount: number;
  reason: string;
  status: "pending" | "done" | "failed" | "unknown" | "returned";
  code: number | null;
  message: string | null;
  game_balance: number | null;
  ref: string | null;
  actor_id: number | null;
  checks: number;
  created_at: number;
  updated_at: number;
  finished_at: number | null;
}

export type TransferReason = "sweep" | "deposit" | "refund" | "reward" | "adjust" | "withdraw";

/** A pending row younger than this may still be waiting for pussy888's answer (setScore times out at 20 s). */
export const PENDING_GRACE = 90_000;
/** "No such order" from getOrder is only believed once the order is this old. */
export const NOT_FOUND_AFTER = 3 * 60_000;
/** After a refused push, the sweep leaves the member alone this long. */
export const FAILED_BACKOFF = 10 * 60_000;

const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

async function activeAccount(userId: number) {
  return q1<{ username: string; status: string }>("SELECT username, status FROM game_accounts WHERE user_id = ? AND status = 'active'", userId);
}

export type PushOutcome =
  | { status: "none" }
  | { status: "done"; amount: number; gameBalance: number | null }
  | { status: "failed"; amount: number; reason: string; message: string }
  | { status: "unknown"; amount: number };

/**
 * Push the member's website balance into their game account (all of it that makes whole hundredths
 * of a credit). "none" when there is nothing to push, no active game account, or the member is not active.
 */
export async function pushToGame(
  userId: number,
  { reason = "sweep", actorId = null, ip = null, ref = null, now = Date.now() }: { reason?: TransferReason; actorId?: number | null; ip?: string | null; ref?: string | null; now?: number } = {},
): Promise<PushOutcome> {
  const account = await activeAccount(userId);
  if (!account) return { status: "none" };
  const reserved = await tx(async () => {
    const u = await q1<{ balance: number; status: string; role: string }>("SELECT balance, status, role FROM users WHERE id = ? FOR UPDATE", userId);
    if (!u || u.role !== "member" || u.status !== "active") return null;
    const amount = movable(Number(u.balance));
    if (amount <= 0) return null;
    const orderId = newOrderId();
    const id = (
      await run(
        `INSERT INTO game_transfers (order_id, user_id, username, amount, reason, status, ref, actor_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
        orderId,
        userId,
        account.username,
        amount,
        reason,
        clip(ref, 40),
        actorId,
        now,
        now,
      )
    ).lastId;
    await move(userId, "balance", -amount, "game_in", { ref: orderId, note: "เติมเครดิตเข้าเกม pussy888", now, actorId });
    return { id, orderId, amount };
  });
  if (!reserved) return { status: "none" };
  const outcome = await setScore(account.username, reserved.amount, reserved.orderId, ip ?? undefined);
  return settlePush(reserved.id, outcome, Date.now());
}

async function settlePush(id: number, outcome: ScoreOutcome, now: number): Promise<PushOutcome> {
  const row = (await q1<TransferRow>("SELECT * FROM game_transfers WHERE id = ?", id))!;
  const amount = Number(row.amount);
  if (outcome.status === "done") {
    await run(
      "UPDATE game_transfers SET status = 'done', code = ?, message = ?, game_balance = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status IN ('pending','unknown')",
      outcome.code,
      clip(outcome.message, 255),
      outcome.balance,
      now,
      now,
      id,
    );
    return { status: "done", amount, gameBalance: outcome.balance };
  }
  if (outcome.status === "failed") {
    await returnPush(row, now, outcome.code, outcome.message);
    return { status: "failed", amount, reason: outcome.reason, message: outcome.message };
  }
  await run(
    "UPDATE game_transfers SET status = 'unknown', code = ?, message = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
    outcome.code,
    clip(outcome.message, 255),
    now,
    id,
  );
  return { status: "unknown", amount };
}

/** A push pussy888 did not apply: the money goes back to the website wallet. */
async function returnPush(row: TransferRow, now: number, code: number | null, message: string | null) {
  await tx(async () => {
    const changed = await run(
      "UPDATE game_transfers SET status = 'returned', code = ?, message = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status IN ('pending','unknown')",
      code,
      clip(message, 255),
      now,
      now,
      row.id,
    );
    if (changed.changes === 1) {
      await move(row.user_id, "balance", Number(row.amount), "game_in", { ref: row.order_id, note: "คืนเครดิต: เติมเข้าเกมไม่สำเร็จ", now });
    }
  });
}

export type PullOutcome =
  | { status: "done"; gameBalance: number | null; orderId: string }
  | { status: "failed"; reason: "inGame" | "insufficient" | "noAccount" | "rejected" | "none"; message: string }
  | { status: "unknown"; orderId: string };

/**
 * Take `amount` satang of credit out of the member's game account. When pussy888 confirms, the credit
 * lands in the website wallet (`game_out`) and `then` runs in the same transaction (it should spend it,
 * e.g. record the withdrawal). If `then` throws, the credit is still recorded as taken out, stays in the
 * website wallet (the sweep moves it back into the game), and the error reaches the caller.
 */
export async function pullFromGame(
  userId: number,
  amount: number,
  { reason, ref = null, actorId = null, ip = null }: { reason: TransferReason; ref?: string | null; actorId?: number | null; ip?: string | null },
  then: (orderId: string) => Promise<void> = async () => {},
): Promise<PullOutcome> {
  if (!Number.isInteger(amount) || amount <= 0) throw new RangeError("amount must be a positive whole number of satang");
  if (amount % gameStep() !== 0) throw new RangeError(`amount must be a multiple of ${gameStep()} satang (a hundredth of a credit)`);
  const account = await activeAccount(userId);
  if (!account) return { status: "failed", reason: "none", message: "no active game account" };
  const now = Date.now();
  const orderId = newOrderId();
  const id = (
    await run(
      `INSERT INTO game_transfers (order_id, user_id, username, amount, reason, status, ref, actor_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      orderId,
      userId,
      account.username,
      -amount,
      reason,
      clip(ref, 40),
      actorId,
      now,
      now,
    )
  ).lastId;
  const outcome = await setScore(account.username, -amount, orderId, ip ?? undefined);
  const at = Date.now();
  if (outcome.status === "failed") {
    await run(
      "UPDATE game_transfers SET status = 'failed', code = ?, message = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status = 'pending'",
      outcome.code,
      clip(outcome.message, 255),
      at,
      at,
      id,
    );
    return { status: "failed", reason: outcome.reason, message: outcome.message };
  }
  if (outcome.status === "unknown") {
    await run("UPDATE game_transfers SET status = 'unknown', code = ?, message = ?, updated_at = ? WHERE id = ? AND status = 'pending'", outcome.code, clip(outcome.message, 255), at, id);
    return { status: "unknown", orderId };
  }
  const record = async () => {
    const changed = await run(
      "UPDATE game_transfers SET status = 'done', code = ?, message = ?, game_balance = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status = 'pending'",
      outcome.code,
      clip(outcome.message, 255),
      outcome.balance,
      at,
      at,
      id,
    );
    if (changed.changes === 1) await move(userId, "balance", amount, "game_out", { ref: orderId, note: "ดึงเครดิตออกจากเกม pussy888", now: at, actorId });
    return changed.changes === 1;
  };
  try {
    await tx(async () => {
      if (!(await record())) throw new Error("transfer already settled");
      await then(orderId);
    });
  } catch (error) {
    // The credit did leave the game: keep it in the website wallet so nothing is lost.
    await tx(record).catch(() => {});
    throw error;
  }
  return { status: "done", gameBalance: outcome.balance, orderId };
}

/** Transfers whose answer never came, settled by asking pussy888 about the order. Returns how many were settled. */
export async function reconcileTransfers(now = Date.now(), limit = 30): Promise<number> {
  const rows = await q<TransferRow>(
    "SELECT * FROM game_transfers WHERE status IN ('pending','unknown') AND updated_at < ? ORDER BY id LIMIT ?",
    now - PENDING_GRACE,
    limit,
  );
  let settled = 0;
  for (const row of rows) {
    let exists: boolean;
    let after: number | null = null;
    try {
      const info = await getOrder(row.order_id);
      exists = info.exists;
      after = info.after;
    } catch (error) {
      await run(
        "UPDATE game_transfers SET checks = checks + 1, message = ?, updated_at = ? WHERE id = ?",
        clip(error instanceof Error ? `getOrder: ${error.message}` : "getOrder failed", 255),
        now,
        row.id,
      );
      continue;
    }
    if (exists) {
      await tx(async () => {
        const changed = await run(
          "UPDATE game_transfers SET status = 'done', game_balance = COALESCE(?, game_balance), checks = checks + 1, updated_at = ?, finished_at = ? WHERE id = ? AND status IN ('pending','unknown')",
          after,
          now,
          now,
          row.id,
        );
        // A pull pussy888 did apply: the credit is out of the game, so it belongs in the website wallet.
        if (changed.changes === 1 && Number(row.amount) < 0) {
          await move(row.user_id, "balance", -Number(row.amount), "game_out", { ref: row.order_id, note: "ดึงเครดิตออกจากเกม (ตรวจย้อนหลัง)", now });
        }
      });
      settled++;
    } else if (now - Number(row.created_at) >= NOT_FOUND_AFTER) {
      if (Number(row.amount) > 0) await returnPush(row, now, row.code, "pussy888 has no such order");
      else
        await run(
          "UPDATE game_transfers SET status = 'failed', checks = checks + 1, message = 'pussy888 has no such order', updated_at = ?, finished_at = ? WHERE id = ? AND status IN ('pending','unknown')",
          now,
          now,
          row.id,
        );
      settled++;
    } else {
      await run("UPDATE game_transfers SET checks = checks + 1, updated_at = ? WHERE id = ?", now, row.id);
    }
  }
  return settled;
}

/**
 * Members whose website wallet holds money (an approved deposit, a refund, a prize…) and whose game
 * account is active, oldest first: their balance is pushed into the game. A member with a transfer
 * still open, or a push refused in the last FAILED_BACKOFF, waits.
 */
export async function sweepToGame(now = Date.now(), limit = 25): Promise<number> {
  const rows = await q<{ id: number }>(
    `SELECT u.id FROM users u JOIN game_accounts g ON g.user_id = u.id AND g.status = 'active'
     WHERE u.role = 'member' AND u.status = 'active' AND u.balance >= ?
       AND NOT EXISTS (
         SELECT 1 FROM game_transfers t WHERE t.user_id = u.id
           AND (t.status IN ('pending','unknown') OR (t.status = 'returned' AND t.updated_at > ?)))
     ORDER BY u.id LIMIT ?`,
    gameStep(),
    now - FAILED_BACKOFF,
    limit,
  );
  let pushed = 0;
  for (const r of rows) {
    const outcome = await pushToGame(r.id, { reason: "sweep", now: Date.now() });
    if (outcome.status === "done") pushed++;
  }
  return pushed;
}

export interface GameBalance {
  /** what the member's game credit is worth in website money, satang */
  balance: number;
  /** the credit as the app shows it, in hundredths */
  credits: number;
  /** playing right now: credit cannot be taken out */
  inGame: boolean;
  active: boolean;
}

/** The member's credit in the game, read live; null without a game account (or when pussy888 has none). */
export async function gameBalanceOf(userId: number): Promise<GameBalance | null> {
  const account = await q1<{ username: string }>("SELECT username FROM game_accounts WHERE user_id = ?", userId);
  if (!account) return null;
  const user = await getUser(account.username);
  return user ? { balance: user.balance, credits: user.credits, inGame: user.inGame, active: user.active } : null;
}

/** Credit pushed but not confirmed yet (it is in neither the website wallet nor, as far as we know, the game). */
export async function inFlight(userId: number): Promise<number> {
  const r = await q1<{ s: number | null }>("SELECT SUM(amount) AS s FROM game_transfers WHERE user_id = ? AND status IN ('pending','unknown') AND amount > 0", userId);
  return Number(r?.s ?? 0);
}

export const isPussy888Error = (e: unknown): e is Pussy888Error => e instanceof Pussy888Error;
