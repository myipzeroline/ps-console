/**
 * The member site's game lobby as staff manage it (/lobby): pussy888 games with a cover picture,
 * each under one tab, ยอดนิยม (hot), มาใหม่ (new) or แจ็คพอต (jackpot). Pure.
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
