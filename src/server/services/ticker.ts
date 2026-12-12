import "server-only";
import { cleanTicker, tickerNotes, type CleanTicker } from "@/domain/ticker";
import { audit, changes } from "./audit";
import { getSettings, setSetting } from "./settings";

/** The ticker page: which real activity the home page's ticker shows, and the messages between it. */

type Actor = { id: number; ip: string | null };

/** From the first save on, the messages here replace the old home-page announcement. */
export async function saveTicker(input: unknown, actor: Actor, now = Date.now()): Promise<{ ok: true } | Extract<CleanTicker, { ok: false }>> {
  const r = cleanTicker(input);
  if (!r.ok) return r;
  const all = await getSettings();
  const before = { ...all.ticker, notes: tickerNotes(all.ticker, all.site) };
  await setSetting("ticker", r.ticker, now);
  await audit(actor.id, "ticker.update", "settings:ticker", changes(before, { ...r.ticker, notes: r.ticker.notes ?? [] }), now, actor.ip);
  return { ok: true };
}
