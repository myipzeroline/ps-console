/**
 * Cashback is the member's net loss in pussy888 over a week (Monday to Sunday). Pure helpers; the
 * paying is `services/weekly-cashback`.
 */
import { addDays, bkkParts, dayKey, dayStartMs, HOUR } from "@/core/rules/time";

/**
 * A week is paid this long after it ends: pussy888's report for the last day (and the sync that copies
 * it, every few minutes) must be final first.
 */
export const WEEK_GRACE_MS = 6 * HOUR;

/** "YYYY-MM-DD" of the Monday of the week containing ms. */
export function weekOf(ms: number): string {
  const { dow } = bkkParts(ms);
  return addDays(dayKey(ms), -((dow + 6) % 7));
}

/** [start, end) of the week that starts on this Monday. */
export const weekRange = (monday: string) => ({ start: dayStartMs(monday), end: dayStartMs(addDays(monday, 7)) });

/** The weeks from `from` (a Monday) that are over and past their grace at `now`, oldest first. */
export function dueWeeks(from: string, now: number): string[] {
  const out: string[] = [];
  for (let week = from; weekRange(week).end + WEEK_GRACE_MS <= now; week = addDays(week, 7)) {
    out.push(week);
    if (out.length >= 520) break;
  }
  return out;
}

/** satang paid back for a net loss at `bp` basis points; nothing for a week that was not lost. */
export const rebateOf = (netLoss: number, bp: number) => (netLoss > 0 && bp > 0 ? Math.floor((netLoss * bp) / 10_000) : 0);

export const nextWeek = (monday: string) => addDays(monday, 7);
