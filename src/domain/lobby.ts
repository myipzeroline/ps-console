import { isImageRef } from "./media-ref";

/**
 * The member site's game lobby as staff manage it (/lobby): pussy888 games with a cover picture,
 * each in one group, ยอดนิยม (hot), มาใหม่ (new) or แจ็คพอต (jackpot). Pure.
 */

export const GAME_CATEGORIES = ["hot", "new", "jackpot"] as const;
export type GameCategory = (typeof GAME_CATEGORIES)[number];
export const isGameCategory = (v: unknown): v is GameCategory => (GAME_CATEGORIES as readonly unknown[]).includes(v);

export const LOBBY_LIMITS = { name: 60, blurb: 200 } as const;
export const LOBBY_LANGS = ["en", "lo", "my", "km"] as const;
export type LobbyI18n = Partial<Record<(typeof LOBBY_LANGS)[number], { blurb: string }>>;

/** The tile's background tint (an OKLCH hue) for a game added by staff, steady for the same name. */
export function hueOf(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
}

export interface LobbyGameInput {
  name: string;
  category: string;
  blurb: string;
  active: boolean;
  i18n?: unknown;
}

export function lobbyGameProblem(g: LobbyGameInput): "name" | "category" | "blurb" | null {
  const name = g.name.trim();
  if (name.length < 1 || name.length > LOBBY_LIMITS.name) return "name";
  if (!isGameCategory(g.category)) return "category";
  if (g.blurb.trim().length > LOBBY_LIMITS.blurb) return "blurb";
  return null;
}

/** Other languages' descriptions: known languages only, trimmed; empty ones dropped (Thai shows instead). */
export function cleanLobbyI18n(input: unknown): LobbyI18n {
  const out: LobbyI18n = {};
  if (typeof input !== "object" || input === null) return out;
  for (const lang of LOBBY_LANGS) {
    const v = (input as Record<string, unknown>)[lang];
    const raw = typeof v === "object" && v !== null ? (v as Record<string, unknown>).blurb : undefined;
    const blurb = typeof raw === "string" ? raw.trim().slice(0, LOBBY_LIMITS.blurb) : "";
    if (blurb) out[lang] = { blurb };
  }
  return out;
}

/**
 * The covers the member site's home page deals as a hand of cards (its PlayGate): the shown games with a
 * usable picture, popular ones first, then new, then jackpot, each group in its order; five when there
 * are five, three when there are three or four, none below that. Keep in step with the member site.
 */
export function homeHand<T extends { id: number; category: string; sort: number; active: boolean; image: string | null }>(games: readonly T[]): T[] {
  const rank = (c: string) => (GAME_CATEGORIES as readonly string[]).indexOf(c);
  const dealt = games.filter((g) => g.active && isImageRef(g.image)).sort((a, b) => rank(a.category) - rank(b.category) || a.sort - b.sort || a.id - b.id);
  return dealt.length >= 5 ? dealt.slice(0, 5) : dealt.length >= 3 ? dealt.slice(0, 3) : [];
}
