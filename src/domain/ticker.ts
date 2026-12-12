/*
 * The home page's scrolling ticker: real activity (paid withdrawals, QR deposits, wheel prizes, points
 * redeemed for credit) between messages staff write. Nothing in it is made up.
 *
 * One file in two places, kept identical: the back office's src/domain/ticker.ts (tests beside it)
 * and the member site's src/server/rules/ticker.ts. Change both together. No imports, so it copies as is.
 */

/** Languages a message can be translated into; Thai is the message itself. */
export const NOTE_LOCALES = ["en", "lo", "my", "km"] as const;
export type NoteLocale = (typeof NOTE_LOCALES)[number];

export type TickerNote = {
  /** stable key for the list */
  id: string;
  /** Thai text, also shown where a translation is missing */
  text: string;
  i18n: Partial<Record<NoteLocale, string>>;
  /** shown from this moment (ms), or straight away */
  from: number | null;
  /** hidden from this moment (ms), or never */
  until: number | null;
  on: boolean;
};

export type TickerSettings = {
  withdraw: boolean;
  deposit: boolean;
  wheel: boolean;
  shop: boolean;
  /** smallest amounts shown, satang */
  minWithdraw: number;
  minDeposit: number;
  /** wheel prizes and points redeemed for credit */
  minReward: number;
  /** how far back the activity goes */
  hours: number;
  /** null until staff first save the ticker page: the old home-page announcement stands in */
  notes: TickerNote[] | null;
};

export const TICKER_HOURS = [24, 48, 72, 168] as const;
export const NOTE_MAX = 160;
export const NOTES_MAX = 10;
const AMOUNT_MAX = 1_000_000_00;

export const DEFAULT_TICKER: TickerSettings = {
  withdraw: true,
  deposit: true,
  wheel: true,
  shop: true,
  minWithdraw: 0,
  minDeposit: 0,
  minReward: 20_00,
  hours: 48,
  notes: null,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const line = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) : "");
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const amount = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(AMOUNT_MAX, Math.max(0, Math.round(v))) : fallback;
const moment = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

export type CleanTicker = { ok: true; ticker: TickerSettings } | { ok: false; error: "noteEmpty" | "noteRange"; note: number };

/** What the back-office form sent, made safe to store. `note` in an error counts from 1. */
export function cleanTicker(input: unknown): CleanTicker {
  const v = isObj(input) ? input : {};
  const d = DEFAULT_TICKER;
  const notes: TickerNote[] = [];
  const ids = new Set<string>();
  const list = Array.isArray(v.notes) ? v.notes.slice(0, NOTES_MAX) : [];
  for (const [i, raw] of list.entries()) {
    const n = isObj(raw) ? raw : {};
    const text = line(n.text);
    if (!text) return { ok: false, error: "noteEmpty", note: i + 1 };
    const from = moment(n.from);
    const until = moment(n.until);
    if (from !== null && until !== null && until <= from) return { ok: false, error: "noteRange", note: i + 1 };
    const i18n: TickerNote["i18n"] = {};
    const given = isObj(n.i18n) ? n.i18n : {};
    for (const l of NOTE_LOCALES) {
      const t = line(given[l]);
      if (t) i18n[l] = t;
    }
    let id = typeof n.id === "string" && /^[a-z0-9]{1,16}$/i.test(n.id) ? n.id : `n${i + 1}`;
    if (ids.has(id)) id = `${id.slice(0, 12)}x${i + 1}`;
    ids.add(id);
    notes.push({ id, text, i18n, from, until, on: bool(n.on, true) });
  }
  return {
    ok: true,
    ticker: {
      withdraw: bool(v.withdraw, d.withdraw),
      deposit: bool(v.deposit, d.deposit),
      wheel: bool(v.wheel, d.wheel),
      shop: bool(v.shop, d.shop),
      minWithdraw: amount(v.minWithdraw, d.minWithdraw),
      minDeposit: amount(v.minDeposit, d.minDeposit),
      minReward: amount(v.minReward, d.minReward),
      hours: (TICKER_HOURS as readonly unknown[]).includes(v.hours) ? (v.hours as number) : d.hours,
      notes,
    },
  };
}

/** The messages as staff keep them; before the ticker page was ever saved, the old announcement. */
export function tickerNotes(t: TickerSettings, site: { announcement: string; announcementI18n?: Partial<Record<string, string>> }): TickerNote[] {
  if (t.notes) return t.notes;
  const text = line(site.announcement);
  if (!text) return [];
  const i18n: TickerNote["i18n"] = {};
  for (const l of NOTE_LOCALES) {
    const s = line(site.announcementI18n?.[l]);
    if (s) i18n[l] = s;
  }
  return [{ id: "home", text, i18n, from: null, until: null, on: true }];
}

/** Messages switched on whose time has come and not yet passed. */
export function liveNotes(notes: TickerNote[], now: number): TickerNote[] {
  return notes.filter((n) => n.on && (n.from === null || n.from <= now) && (n.until === null || now < n.until));
}

export function noteText(n: TickerNote, locale: string): string {
  return (locale !== "th" && n.i18n[locale as NoteLocale]?.trim()) || n.text;
}

/** One of each kind in turn (each list newest first), so no kind runs on for long; at most `cap`. */
export function interleave<T>(lists: T[][], cap: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < cap && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length && out.length < cap) out.push(l[i]);
  }
  return out;
}

/** Messages first; in a long run they come round again halfway. */
export function mixNotes<E, N>(events: E[], notes: N[]): (E | N)[] {
  if (notes.length === 0) return events;
  if (events.length <= 9) return [...notes, ...events];
  const half = Math.ceil(events.length / 2);
  return [...notes, ...events.slice(0, half), ...notes, ...events.slice(half)];
}

/** How long something took, worth showing only when it was quick (under an hour). */
export function quickness(ms: number): { unit: "s" | "m"; n: number } | null {
  if (!Number.isFinite(ms) || ms < 0 || ms >= 60 * 60_000) return null;
  if (ms < 60_000) return { unit: "s", n: Math.max(1, Math.round(ms / 1000)) };
  return { unit: "m", n: Math.min(59, Math.max(1, Math.round(ms / 60_000))) };
}

const BKK = 7 * 60 * 60_000;

/** A moment as the value of an `<input type="datetime-local">`, in Bangkok time. */
export function toBkkInput(ms: number | null): string {
  return ms === null ? "" : new Date(ms + BKK).toISOString().slice(0, 16);
}

/** The value of an `<input type="datetime-local">`, read as Bangkok time. */
export function fromBkkInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - BKK;
  return toBkkInput(ms) === value ? ms : null;
}
