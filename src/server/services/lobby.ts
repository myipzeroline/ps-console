import "server-only";
import { cleanLobbyI18n, hueOf, lobbyGameProblem, type GameCategory, type LobbyGameInput, type LobbyI18n } from "@/domain/lobby";
import { errorsT } from "@/i18n/server";
import { json, q, q1, run, tx } from "@/server/db";
import { removeImage } from "@/server/uploads";
import { audit } from "./audit";

/**
 * The lobby's games (lobby_games). The member site reads the active ones, ordered per tab; it caches
 * them for a few minutes, so a change shows there shortly after it is saved.
 */

export interface LobbyGame {
  id: number;
  name: string;
  category: GameCategory;
  /** a picture reference (domain/media-ref): a CDN address, an upload, or a cover bundled with the member site */
  image: string;
  blurb: string;
  i18n: LobbyI18n;
  hue: number;
  sort: number;
  active: boolean;
}

type Row = { id: number; name: string; category: GameCategory; image: string; blurb: string; i18n: string | null; hue: number; sort: number; active: number };

const toGame = (r: Row): LobbyGame => ({
  id: Number(r.id),
  name: r.name,
  category: r.category,
  image: r.image,
  blurb: r.blurb,
  i18n: json.parse(r.i18n, {}),
  hue: Number(r.hue),
  sort: Number(r.sort),
  active: r.active === 1,
});

export async function listLobbyGames(): Promise<LobbyGame[]> {
  return (await q<Row>("SELECT id, name, category, image, blurb, i18n, hue, sort, active FROM lobby_games ORDER BY category, sort, id")).map(toGame);
}

/** Add (id null, with its cover already stored) or edit a game's words. */
export async function saveLobbyGame(
  id: number | null,
  input: LobbyGameInput,
  image: string | null,
  actorId: number,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const e = (await errorsT()).lobby;
  const problem = lobbyGameProblem(input);
  if (problem) return { ok: false, error: e[problem] };
  const name = input.name.trim();
  const category = input.category as GameCategory;
  const blurb = input.blurb.trim();
  const i18n = json.str(cleanLobbyI18n(input.i18n));
  const now = Date.now();
  if (id === null) {
    if (!image) return { ok: false, error: e.image };
    const max = (await q1<{ m: number | null }>("SELECT MAX(sort) AS m FROM lobby_games WHERE category = ?", category))?.m ?? 0;
    const newId = (
      await run(
        "INSERT INTO lobby_games (name, category, image, blurb, i18n, hue, sort, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        name,
        category,
        image,
        blurb,
        i18n,
        hueOf(name),
        Number(max) + 1,
        input.active ? 1 : 0,
        now,
        now,
      )
    ).lastId;
    await audit(actorId, "lobby.create", `lobby:${newId}`, { name, category });
    return { ok: true, id: newId };
  }
  const old = await q1<{ category: GameCategory }>("SELECT category FROM lobby_games WHERE id = ?", id);
  if (!old) return { ok: false, error: e.notFound };
  // A game moved to another tab goes to the end of that tab.
  const sort =
    old.category === category ? null : Number((await q1<{ m: number | null }>("SELECT MAX(sort) AS m FROM lobby_games WHERE category = ?", category))?.m ?? 0) + 1;
  await run(
    `UPDATE lobby_games SET name = ?, category = ?, blurb = ?, i18n = ?, active = ?, updated_at = ?${sort === null ? "" : ", sort = ?"} WHERE id = ?`,
    ...[name, category, blurb, i18n, input.active ? 1 : 0, now, ...(sort === null ? [] : [sort]), id],
  );
  await audit(actorId, "lobby.update", `lobby:${id}`, { name, category, active: input.active });
  return { ok: true, id };
}

/** A new cover. The old one is deleted when it was an upload (covers bundled with the site stay). */
export async function setLobbyGameImage(id: number, image: string, actorId: number) {
  const old = await q1<{ image: string }>("SELECT image FROM lobby_games WHERE id = ?", id);
  if (!old) return false;
  await run("UPDATE lobby_games SET image = ?, updated_at = ? WHERE id = ?", image, Date.now(), id);
  if (old.image !== image) await removeImage(old.image);
  await audit(actorId, "lobby.image", `lobby:${id}`);
  return true;
}

/** One step up or down within its tab. */
export async function moveLobbyGame(id: number, dir: -1 | 1, actorId: number) {
  await tx(async () => {
    const me = await q1<{ category: GameCategory }>("SELECT category FROM lobby_games WHERE id = ? FOR UPDATE", id);
    if (!me) return;
    const list = await q<{ id: number }>("SELECT id FROM lobby_games WHERE category = ? ORDER BY sort, id FOR UPDATE", me.category);
    const i = list.findIndex((g) => Number(g.id) === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (const [k, g] of list.entries()) await run("UPDATE lobby_games SET sort = ? WHERE id = ?", k + 1, g.id);
    await audit(actorId, "lobby.move", `lobby:${id}`, { dir });
  });
}

export async function deleteLobbyGame(id: number, actorId: number) {
  const old = await q1<{ name: string; image: string }>("SELECT name, image FROM lobby_games WHERE id = ?", id);
  if (!old) return false;
  await run("DELETE FROM lobby_games WHERE id = ?", id);
  await removeImage(old.image);
  await audit(actorId, "lobby.delete", `lobby:${id}`, { name: old.name });
  return true;
}
