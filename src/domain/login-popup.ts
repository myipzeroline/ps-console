/*
 * The popup members see when they sign in, and again each time they open the site signed in: one or
 * more announcements (a picture, words, or both, with a button to a page), switched on and off on the
 * back office's popup page. A member may hide it for the rest of the day; a changed popup shows again.
 *
 * One file in two places, kept identical: the back office's src/domain/login-popup.ts (tests beside it)
 * and the member site's src/server/rules/login-popup.ts. Change both together. No imports, so it copies as is.
 */

/** Languages an announcement can be translated into; Thai is the announcement itself. */
export const POPUP_LOCALES = ["en", "lo", "my", "km"] as const;
export type PopupLocale = (typeof POPUP_LOCALES)[number];

export type PopupWords = {
  title: string;
  /** may run over a few lines */
  body: string;
  /** the button's words; with a link and no words the member site says "ดูรายละเอียด" */
  cta: string;
};

export type PopupSlide = PopupWords & {
  /** stable key for the list */
  id: string;
  /** picture reference (an upload's name or a CDN address), or null for words only */
  image: string | null;
  /** the picture's size in pixels, so the popup keeps its shape while the picture loads (0 when unknown) */
  width: number;
  height: number;
  /** where the button and the picture lead: a site path or an https address; "" for no button */
  href: string;
  /** other languages; a field left empty shows the Thai */
  i18n: Partial<Record<PopupLocale, Partial<PopupWords>>>;
  on: boolean;
};

export type LoginPopup = {
  /** the switch for the whole popup; the announcements keep their own switches */
  enabled: boolean;
  slides: PopupSlide[];
};

export const POPUP_SLIDES_MAX = 5;
export const POPUP_LIMITS = { title: 80, body: 400, cta: 30, href: 255 } as const;

export const DEFAULT_LOGIN_POPUP: LoginPopup = { enabled: true, slides: [] };

export const SLIDE_ID = /^[a-z0-9]{1,16}$/;

/** A new announcement's key. */
export const newSlideId = (now = Date.now()) => `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 16);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** One line: spaces folded. */
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** A few lines: each one trimmed, at most one empty line in a row. */
const lines = (v: unknown, max: number) =>
  typeof v === "string"
    ? v
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((l) => l.replace(/\s+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, max)
    : "";

/**
 * Where a button may lead: a path on the member site ("/promotions", "/wallet#deposit") or an https
 * address. "" means no button; null means refused. Backslashes and spaces are refused: browsers read
 * "/\\evil.example" as another site.
 */
export function popupHref(v: unknown): string | null {
  const h = typeof v === "string" ? v.trim() : "";
  if (h === "") return "";
  if (h.length > POPUP_LIMITS.href || /[\s\\]/.test(h)) return null;
  if (h.startsWith("/") && !h.startsWith("//")) return h;
  if (/^https:\/\/[^/$.?#][^\s]*$/i.test(h)) return h;
  return null;
}

export type SlideFields = Pick<PopupSlide, "title" | "body" | "cta" | "href" | "i18n" | "on">;

/** The words, link and switch the back-office form sent, made safe to store. The picture is handled apart. */
export function cleanSlideFields(input: unknown): { ok: true; fields: SlideFields } | { ok: false; error: "href" } {
  const v = isObj(input) ? input : {};
  const href = popupHref(v.href);
  if (href === null) return { ok: false, error: "href" };
  const i18n: SlideFields["i18n"] = {};
  const given = isObj(v.i18n) ? v.i18n : {};
  for (const l of POPUP_LOCALES) {
    const w = isObj(given[l]) ? (given[l] as Obj) : {};
    const entry: Partial<PopupWords> = {};
    const title = line(w.title, POPUP_LIMITS.title);
    const body = lines(w.body, POPUP_LIMITS.body);
    const cta = line(w.cta, POPUP_LIMITS.cta);
    if (title) entry.title = title;
    if (body) entry.body = body;
    if (cta) entry.cta = cta;
    if (title || body || cta) i18n[l] = entry;
  }
  return {
    ok: true,
    fields: {
      title: line(v.title, POPUP_LIMITS.title),
      body: lines(v.body, POPUP_LIMITS.body),
      cta: line(v.cta, POPUP_LIMITS.cta),
      href,
      i18n,
      on: typeof v.on === "boolean" ? v.on : true,
    },
  };
}

/** An announcement shows only with a picture or Thai words. */
export const hasContent = (s: Pick<PopupSlide, "image" | "title" | "body">) => s.image !== null || s.title !== "" || s.body !== "";

const size = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(10_000, Math.round(v)) : 0);

/** The stored popup, whatever shape it has, as a LoginPopup: broken announcements are left out, a bad link dropped. */
export function readLoginPopup(value: unknown): LoginPopup {
  const v = isObj(value) ? value : {};
  const slides: PopupSlide[] = [];
  const ids = new Set<string>();
  for (const raw of Array.isArray(v.slides) ? v.slides : []) {
    if (slides.length >= POPUP_SLIDES_MAX) break;
    if (!isObj(raw) || typeof raw.id !== "string" || !SLIDE_ID.test(raw.id) || ids.has(raw.id)) continue;
    const r = cleanSlideFields({ ...raw, href: popupHref(raw.href) ?? "" });
    if (!r.ok) continue;
    const image = typeof raw.image === "string" && raw.image !== "" && raw.image.length <= 300 ? raw.image : null;
    ids.add(raw.id);
    slides.push({ id: raw.id, image, width: image ? size(raw.width) : 0, height: image ? size(raw.height) : 0, ...r.fields });
  }
  return { enabled: typeof v.enabled === "boolean" ? v.enabled : DEFAULT_LOGIN_POPUP.enabled, slides };
}

/** What members see now: nothing while the popup is off, else the announcements switched on that have something to show. */
export function liveSlides(p: LoginPopup): PopupSlide[] {
  return p.enabled ? p.slides.filter((s) => s.on && hasContent(s)) : [];
}

/** An announcement's words in a language; the Thai where a translation is missing. */
export function slideWords(s: PopupSlide, locale: string): PopupWords {
  const t = locale === "th" ? undefined : s.i18n[locale as PopupLocale];
  return { title: t?.title || s.title, body: t?.body || s.body, cta: t?.cta || s.cta };
}

/**
 * A short stamp of what members are shown, the same in every language. A member's "not again today"
 * holds for one stamp only, so a changed popup shows again the same day.
 */
export function popupStamp(slides: readonly PopupSlide[]): string {
  const text = JSON.stringify(slides.map((s) => [s.id, s.image, s.title, s.body, s.cta, s.href, s.i18n]));
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
