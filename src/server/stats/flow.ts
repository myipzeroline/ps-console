import "server-only";
import { addDays, BKK_OFFSET_MS, bkkParts, DAY, dayKey, dayStartMs, HOUR } from "@/core/rules/time";
import { baselineAverages, rollingHours, type FlowPoint } from "@/domain/flow";
import { bucketSql, bucketsOf, resolveRange, type DateRange } from "@/domain/periods";
import { q, tolerateMissingColumn, tolerateMissingTable } from "@/server/db";
import { rangeStats } from "@/server/stats/store";
import type { DayStats } from "@/server/stats/types";

/*
 * Money-flow figures for the dashboard and the payment gateway page: money in and out over time against
 * what usually happens (the 7 days before), how deposits arrive (QR, matched from the bank's LINE
 * notification, checked by staff), what became of QR payment requests and gateway payouts, and how
 * bank notices were matched. Amounts are satang. Callers check the viewer's permissions.
 */

export type MoneyFlow = { kind: "rolling" | "hours" | "days"; points: FlowPoint[] };

const dayNo = (key: string) => Math.floor((dayStartMs(key) + BKK_OFFSET_MS) / DAY);
const clock = (ms: number) => `${String(bkkParts(ms).hh).padStart(2, "0")}:00`;

async function statsDays(from: string, to: string, now: number): Promise<Map<number, DayStats>> {
  const r = resolveRange({ from, to }, now);
  if (!r) return new Map();
  return new Map((await rangeStats(r, now)).days.map((d) => [d._id, d]));
}

/**
 * Today: the last 24 hours (crossing midnight). Another single day: its 24 hours. Longer: day by day.
 * Each point carries the mean of the same hour (or of the days) over the 7 days before it.
 */
export async function moneyFlow(range: DateRange, now: number, dayLabel: (ms: number) => string): Promise<MoneyFlow> {
  const today = dayKey(now);
  if (range.bucket === "hour") {
    const last = range.from === today ? today : range.from;
    const first = addDays(last, -8);
    const days = await statsDays(first, last, now);
    const keys = Array.from({ length: 9 }, (_, i) => addDays(first, i));
    const hoursOf = (pick: (d: DayStats) => number[]) => keys.map((k) => pick(days.get(dayNo(k)) ?? EMPTY_DAY).slice(0, 24));
    const dep = hoursOf((d) => d.deposits.hours);
    const wd = hoursOf((d) => d.withdrawals.hours);
    const hour = last === today ? bkkParts(now).hh : 23;
    const a = rollingHours(dep, hour);
    const b = rollingHours(wd, hour);
    const points = a
      .map((p, i) => {
        const startMs = dayStartMs(keys[p.day]) + p.hour * HOUR;
        return { label: clock(startMs), startMs, deposits: p.value, withdrawals: b[i].value, depositsAvg: p.average, withdrawalsAvg: b[i].average };
      })
      // another day: only its own hours
      .filter((p) => last === today || dayKey(p.startMs) === last);
    return { kind: last === today ? "rolling" : "hours", points };
  }
  const days = await statsDays(addDays(range.from, -7), range.to, now);
  const visible = Array.from({ length: range.days }, (_, i) => addDays(range.from, i));
  const before = Array.from({ length: 7 }, (_, i) => addDays(range.from, i - 7));
  const sum = (k: string, pick: (d: DayStats) => number) => pick(days.get(dayNo(k)) ?? EMPTY_DAY);
  const depAvg = baselineAverages(
    visible.map((k) => sum(k, (d) => d.deposits.sum)),
    before.map((k) => sum(k, (d) => d.deposits.sum)),
  );
  const wdAvg = baselineAverages(
    visible.map((k) => sum(k, (d) => d.withdrawals.sum)),
    before.map((k) => sum(k, (d) => d.withdrawals.sum)),
  );
  return {
    kind: "days",
    points: visible.map((k, i) => ({
      label: dayLabel(dayStartMs(k)),
      startMs: dayStartMs(k),
      deposits: sum(k, (d) => d.deposits.sum),
      withdrawals: sum(k, (d) => d.withdrawals.sum),
      depositsAvg: depAvg[i],
      withdrawalsAvg: wdAvg[i],
    })),
  };
}

const EMPTY_DAY = {
  deposits: { n: 0, sum: 0, hours: Array(24).fill(0) },
  withdrawals: { n: 0, sum: 0, hours: Array(24).fill(0) },
} as unknown as DayStats;

type Part = { n: number; sum: number };
const part = (): Part => ({ n: 0, sum: 0 });
const add = (p: Part, n: number | string, s: number | string | null) => {
  p.n += Number(n);
  p.sum += Number(s ?? 0);
};

/** Deposits credited in the range by how they came in (the same deposits the dashboard totals count). */
export async function depositChannels(range: DateRange) {
  const out = { qr: part(), line: part(), staff: part() };
  type Row = { c: string; n: number; s: number | null };
  const rows = await tolerateMissingColumn(
    () =>
      q<Row>(
        `SELECT CASE WHEN method = 'gateway' THEN 'qr' WHEN notice_id IS NOT NULL AND reviewed_by IS NULL THEN 'line' ELSE 'staff' END AS c,
           COUNT(*) AS n, SUM(amount) AS s
         FROM deposits WHERE status = 'approved' AND reviewed_at >= ? AND reviewed_at < ? GROUP BY c`,
        range.startMs,
        range.endMs,
      ),
    null,
  );
  // Before the bank-notice columns (migration 19), then before the gateway ones (17).
  const list =
    rows ??
    (await tolerateMissingColumn(
      () =>
        q<Row>(
          "SELECT CASE WHEN method = 'gateway' THEN 'qr' ELSE 'staff' END AS c, COUNT(*) AS n, SUM(amount) AS s FROM deposits WHERE status = 'approved' AND reviewed_at >= ? AND reviewed_at < ? GROUP BY c",
          range.startMs,
          range.endMs,
        ),
      null,
    )) ??
    (await q<Row>(
      "SELECT 'staff' AS c, COUNT(*) AS n, SUM(amount) AS s FROM deposits WHERE status = 'approved' AND reviewed_at >= ? AND reviewed_at < ?",
      range.startMs,
      range.endMs,
    ));
  for (const r of list) add(out[r.c as keyof typeof out] ?? out.staff, r.n, r.s);
  return out;
}

/** QR payment requests made in the range (one gateway or all), by what became of them. */
/** The note the member site writes on a QR deposit the member cancelled (the rest of the closed ones ran out of time). */
const CANCELLED_NOTE = "ยกเลิกโดยสมาชิก";

export async function gatewayRequests(range: DateRange, gatewayId?: number) {
  const out = { paid: part(), waiting: part(), expired: part(), cancelled: part() };
  const rows = await tolerateMissingColumn(
    () =>
      q<{ status: string; cancelled: number | null; n: number; s: number | null }>(
        `SELECT status, (status = 'rejected' OR note = ?) AS cancelled, COUNT(*) AS n, SUM(amount) AS s FROM deposits
         WHERE method = 'gateway' AND created_at >= ? AND created_at < ?${gatewayId ? " AND gateway_id = ?" : ""} GROUP BY status, cancelled`,
        CANCELLED_NOTE,
        range.startMs,
        range.endMs,
        ...(gatewayId ? [gatewayId] : []),
      ),
    [],
  );
  for (const r of rows) {
    const bucket = r.status === "approved" ? out.paid : r.status === "awaiting" || r.status === "pending" ? out.waiting : Number(r.cancelled) ? out.cancelled : out.expired;
    add(bucket, r.n, r.s);
  }
  return out;
}

/**
 * Withdrawals asked for in the range: paid, still waiting, refused; how long paying took on average
 * (asked to paid); and how many went out through a payment gateway, with its fees.
 */
export async function withdrawalOutcomes(range: DateRange) {
  const out = { paid: part(), waiting: part(), rejected: part(), payMs: null as number | null, gateway: { n: 0, fee: 0 } };
  const rows = await q<{ status: string; n: number; s: number | null; t: number | null }>(
    `SELECT status, COUNT(*) AS n, SUM(amount) AS s, AVG(CASE WHEN status = 'approved' AND reviewed_at >= created_at THEN reviewed_at - created_at END) AS t
     FROM withdrawals WHERE created_at >= ? AND created_at < ? GROUP BY status`,
    range.startMs,
    range.endMs,
  );
  for (const r of rows) {
    add(r.status === "approved" ? out.paid : r.status === "rejected" ? out.rejected : out.waiting, r.n, r.s);
    if (r.status === "approved" && r.t !== null) out.payMs = Number(r.t);
  }
  const g = await tolerateMissingColumn(
    async () =>
      (
        await q<{ n: number; fee: number | null }>(
          "SELECT COUNT(*) AS n, SUM(payout_fee) AS fee FROM withdrawals WHERE payout_method = 'gateway' AND created_at >= ? AND created_at < ?",
          range.startMs,
          range.endMs,
        )
      )[0],
    undefined,
  );
  out.gateway = { n: Number(g?.n ?? 0), fee: Number(g?.fee ?? 0) };
  return out;
}

const OUT_STATUSES = new Set(["sending", "unknown", "pending", "processing", "pending_review", "in_review"]);

/** Withdrawals sent to a payment gateway in the range: paid, still out, or failed and back with staff; and the fees. */
export async function gatewayPayouts(range: DateRange, gatewayId?: number) {
  const out = { paid: part(), out: part(), failed: part(), fee: 0 };
  const rows = await tolerateMissingColumn(
    () =>
      q<{ status: string; ps: string | null; n: number; s: number | null; fee: number | null }>(
        `SELECT status, payout_status AS ps, COUNT(*) AS n, SUM(COALESCE(payout_paid, amount)) AS s, SUM(payout_fee) AS fee FROM withdrawals
         WHERE payout_method = 'gateway' AND payout_at >= ? AND payout_at < ?${gatewayId ? " AND payout_gateway_id = ?" : ""} GROUP BY status, payout_status`,
        range.startMs,
        range.endMs,
        ...(gatewayId ? [gatewayId] : []),
      ),
    [],
  );
  for (const r of rows) {
    out.fee += Number(r.fee ?? 0);
    const bucket = r.status === "approved" ? out.paid : r.ps && OUT_STATUSES.has(r.ps) ? out.out : out.failed;
    add(bucket, r.n, r.s);
  }
  return out;
}

/** Money the banks reported through LINE in the range, by how it was matched. null before any account was bound. */
export async function lineMatches(range: DateRange) {
  const bound = await tolerateMissingColumn(
    async () => Number((await q<{ n: number }>("SELECT COUNT(*) AS n FROM bank_accounts WHERE notify_mid IS NOT NULL AND archived_at IS NULL"))[0]?.n ?? 0),
    0,
  );
  const rows = await tolerateMissingTable(
    () =>
      q<{ status: string; by: string | null; n: number; s: number | null }>(
        `SELECT status, matched_by AS \`by\`, COUNT(*) AS n, SUM(amount) AS s FROM bank_notices
         WHERE kind = 'incoming' AND received_at >= ? AND received_at < ? GROUP BY status, matched_by`,
        range.startMs,
        range.endMs,
      ),
    [],
  );
  if (bound === 0 && rows.length === 0) return null;
  const out = { auto: part(), staff: part(), review: part(), closed: part() };
  for (const r of rows) {
    const bucket = r.status === "matched" ? (r.by === "auto" || r.by === "late" ? out.auto : out.staff) : r.status === "ignored" ? out.closed : out.review;
    add(bucket, r.n, r.s);
  }
  return out;
}

/** Bank notices waiting for staff, now (the dashboard's to-do count). */
export async function noticesToReview() {
  return tolerateMissingTable(
    async () => {
      const r = (await q<{ n: number; s: number | null }>("SELECT COUNT(*) AS n, SUM(amount) AS s FROM bank_notices WHERE status = 'review'"))[0];
      return { n: Number(r?.n ?? 0), sum: Number(r?.s ?? 0) };
    },
    { n: 0, sum: 0 },
  );
}

/** The payment gateway page's chart: QR deposits credited and gateway payouts paid, per hour or day of the range. */
export async function gatewayFlow(range: DateRange, dayLabel: (ms: number) => string, gatewayId?: number) {
  const dep = await tolerateMissingColumn(
    () =>
      q<{ k: number; s: number | null }>(
        `SELECT ${bucketSql(range, "reviewed_at")} AS k, SUM(amount) AS s FROM deposits
         WHERE method = 'gateway' AND status = 'approved' AND reviewed_at >= ? AND reviewed_at < ?${gatewayId ? " AND gateway_id = ?" : ""} GROUP BY k`,
        range.startMs,
        range.endMs,
        ...(gatewayId ? [gatewayId] : []),
      ),
    [],
  );
  const wd = await tolerateMissingColumn(
    () =>
      q<{ k: number; s: number | null }>(
        `SELECT ${bucketSql(range, "reviewed_at")} AS k, SUM(COALESCE(payout_paid, amount)) AS s FROM withdrawals
         WHERE payout_method = 'gateway' AND status = 'approved' AND reviewed_at >= ? AND reviewed_at < ?${gatewayId ? " AND payout_gateway_id = ?" : ""} GROUP BY k`,
        range.startMs,
        range.endMs,
        ...(gatewayId ? [gatewayId] : []),
      ),
    [],
  );
  const a = new Map(dep.map((r) => [Number(r.k), Number(r.s ?? 0)]));
  const b = new Map(wd.map((r) => [Number(r.k), Number(r.s ?? 0)]));
  return bucketsOf(range, dayLabel).map((k) => ({
    label: k.label,
    startMs: k.startMs,
    deposits: a.get(k.key) ?? 0,
    withdrawals: b.get(k.key) ?? 0,
    depositsAvg: null,
    withdrawalsAvg: null,
  }));
}
