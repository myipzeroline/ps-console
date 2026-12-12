import "server-only";
import { payWeeklyCashback } from "./weekly-cashback";
import { hostname } from "node:os";
import { outsideTx, q1, run, tolerateMissingColumn, tolerateMissingTable, withLock } from "@/server/db";
import { pussy888Ready } from "@/server/pussy888";
import { pruneEmployeeSessions } from "./employee-auth";
import { expireDeposits } from "./finance";
import { reconcileTransfers, sweepToGame } from "./game-wallet";
import { payReferralCommission, SYNC_EVERY, syncGameStats } from "./game-stats";
import { promoteMembers } from "./levels";
import { pruneRateLimits } from "./ratelimit";
import { rollupStats } from "@/server/stats/rollup";
import { sealAudit, verifyAudit } from "./audit";
import { processPaymentEvents, reconcileGatewayDeposits } from "./payments";
import { processPayoutEvents, reconcilePayouts } from "./payouts";

/**
 * Background work: expire deposits, credit deposits paid through a payment gateway, settle pussy888 transfers whose answer was lost, push money waiting
 * in website wallets into the game, copy pussy888's daily figures, pay referral commission and weekly
 * cashback, seal the audit log, and clean up old rows. Every app instance runs the timer, but MariaDB
 * named locks let only one of them do each kind of work at a time.
 */
type State = {
  timer?: ReturnType<typeof setInterval>;
  payTimer?: ReturnType<typeof setInterval>;
  lastTick: number;
  lastPrune: number;
  lastStats?: number;
  lastVerify?: number;
  lastGameStats?: number;
  ticking: boolean;
  gaming: boolean;
  paying?: boolean;
};
const state = ((globalThis as unknown as { __pussymobiScheduler?: State }).__pussymobiScheduler ??= {
  lastTick: 0,
  lastPrune: 0,
  ticking: false,
  gaming: false,
});

export const LOCK_NAME = "pussymobi-admin:scheduler";
const GAME_LOCK = "pussymobi-admin:game";
const PAY_LOCK = "pussymobi-admin:payments";
/** Set SCHEDULER=off to run this instance without background work. */
export const schedulerEnabled = () => process.env.SCHEDULER !== "off";

const TICK_MS = 20_000;
/** Between ticks, how often to look for payment-gateway news: a paid deposit is credited within seconds. */
const PAY_WATCH_MS = 3_000;
const PRUNE_EVERY = 60 * 60_000;
/** Dashboard and report summaries in MongoDB (no-op without MongoDB). */
const STATS_EVERY = 60_000;
/** Full walk of the audit hash chain (sealing runs every tick). */
const VERIFY_EVERY = 6 * 60 * 60_000;

/** Run one job; log a failure instead of letting it stop the jobs after it. */
async function job(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    console.error(`[scheduler] ${name} failed:`, error instanceof Error ? error.message : error);
  }
}

export async function tick(now = Date.now()) {
  if (state.ticking) return;
  state.ticking = true;
  try {
    const r = await withLock(LOCK_NAME, async () => {
      await job("weekly cashback", () => payWeeklyCashback(now));
      await job("referral commission", () => payReferralCommission(now));
      await job("deposit expiry", () => expireDeposits(now));
      if (now - state.lastPrune > PRUNE_EVERY) {
        await job("pruning", async () => {
          await pruneEmployeeSessions(now);
          await pruneRateLimits(now);
          state.lastPrune = now;
        });
      }
      await job("audit sealing", () => sealAudit(now));
      if (now - (state.lastVerify ?? 0) >= VERIFY_EVERY) {
        state.lastVerify = now;
        await job("audit verification", () => verifyAudit(now));
      }
      if (now - (state.lastStats ?? 0) >= STATS_EVERY) {
        state.lastStats = now;
        // Summaries are rebuilt on read when stale, so a failure here only costs speed, never numbers.
        await job("stats rollup", () => rollupStats(now));
      }
      await run(
        "INSERT INTO system_status (name, `value`, updated_at) VALUES ('scheduler', ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
        JSON.stringify({ host: hostname(), pid: process.pid }),
        now,
      );
    });
    if (r.ran) state.lastTick = now;
  } finally {
    state.ticking = false;
  }
  // pussy888 and payment-gateway calls can be slow: each runs under its own lock so they never hold up the jobs above.
  void gameTick(now).catch((error) => console.error("[scheduler] pussy888", error));
  void paymentTick(now).catch((error) => console.error("[scheduler] payments", error));
}

/** Payment-gateway deposits: callbacks to act on, and open payins to ask the gateway about. */
export async function paymentTick(now = Date.now()) {
  if (state.paying) return;
  state.paying = true;
  try {
    await withLock(PAY_LOCK, async () => {
      await job("gateway callbacks", () => processPaymentEvents(now));
      await job("gateway deposits", () => reconcileGatewayDeposits(now));
      await job("gateway payout callbacks", () => processPayoutEvents(now));
      await job("gateway payouts", () => reconcilePayouts(now));
    });
  } finally {
    state.paying = false;
  }
}

/** Transfers waiting for an answer, money waiting to go into the game, and the daily figures. */
export async function gameTick(now = Date.now()) {
  if (state.gaming || !pussy888Ready()) return;
  state.gaming = true;
  try {
    await withLock(GAME_LOCK, async () => {
      await job("pussy888 reconcile", () => reconcileTransfers(now));
      await job("pussy888 sweep", () => sweepToGame(now));
      if (now - (state.lastGameStats ?? 0) >= SYNC_EVERY) {
        state.lastGameStats = now;
        await job("pussy888 daily figures", () => syncGameStats(now));
        // Fresh wagers can lift members to a new VIP level (and pay its bonus).
        await job("VIP levels", () => promoteMembers(now));
      }
    });
  } finally {
    state.gaming = false;
  }
}

/**
 * One cheap query every few seconds; the payment job runs only when a callback is waiting or a deposit
 * asks to be checked (tables missing before migration 17: nothing to do).
 */
export async function paymentWatch(now = Date.now()) {
  if (state.paying) return;
  const work = await tolerateMissingTable(
    () =>
      tolerateMissingColumn(
        () =>
          q1<{ w: number }>(
            `SELECT (EXISTS (SELECT 1 FROM payment_events WHERE processed_at IS NULL AND kind = 'payin')
                  OR EXISTS (SELECT 1 FROM deposits WHERE method = 'gateway' AND gateway_checked_at IS NULL)) AS w`,
          ),
        undefined,
      ),
    undefined,
  );
  // Withdrawals sent to a gateway (migration 18): asked on their own, so a database before it still runs the rest.
  const payouts =
    Number(work?.w) === 1
      ? undefined
      : await tolerateMissingColumn(
          () =>
            q1<{ w: number }>(
              `SELECT (EXISTS (SELECT 1 FROM payment_events WHERE processed_at IS NULL AND kind = 'payout')
                    OR EXISTS (SELECT 1 FROM withdrawals WHERE payout_ref IS NOT NULL AND payout_checked_at IS NULL)) AS w`,
            ),
          undefined,
        );
  if (Number(work?.w) === 1 || Number(payouts?.w) === 1) await paymentTick(now);
}

/** Start the timer once per process (called from instrumentation at server start). */
export function startScheduler() {
  if (state.timer || !schedulerEnabled()) return;
  // Never inherit a request's transaction context.
  outsideTx(() => {
    state.timer = setInterval(() => {
      tick().catch((error) => console.error("[scheduler] tick failed", error));
    }, TICK_MS);
    state.timer.unref?.();
    state.payTimer = setInterval(() => {
      paymentWatch().catch((error) => console.error("[scheduler] payment watch failed", error));
    }, PAY_WATCH_MS);
    state.payTimer.unref?.();
    tick().catch((error) => console.error("[scheduler] first tick failed", error));
  });
}

export const schedulerState = () => ({ running: !!state.timer, lastTick: state.lastTick });
