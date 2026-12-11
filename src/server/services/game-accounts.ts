import "server-only";
import { q1, run, withLock } from "@/server/db";
import { newGamePassword, openPassword, sealPassword } from "@/server/game-secret";
import { addPlayer, changePassword, getUser, Pussy888Error, randomUserName, setPlayerEnabled } from "@/server/pussy888";

/**
 * Each member has one pussy888 player account, made the first time it is needed (registration on the
 * member site, or staff from the member page). The username comes from pussy888 (RandomUserName); the
 * password is made here and kept encrypted, because the member signs in to the pussy888 app with it.
 *
 * Shared with the member site (../pussymobi/src/server/game-accounts.ts): no back-office imports.
 */

export interface GameAccountRow {
  user_id: number;
  username: string;
  password_enc: string | null;
  status: "active" | "disabled";
  created_at: number;
  updated_at: number;
}

export async function gameAccountOf(userId: number): Promise<GameAccountRow | null> {
  return (await q1<GameAccountRow>("SELECT * FROM game_accounts WHERE user_id = ?", userId)) ?? null;
}

export type EnsureResult = { ok: true; account: GameAccountRow; created: boolean } | { ok: false; error: "member" | "api" | "busy"; message?: string };

/**
 * The member's game account, created on pussy888 when there is none yet. One member at a time (a
 * named lock), so two requests never make two accounts. The row is written first and removed again if
 * pussy888 refuses, so a crash in between leaves a row that `repairGameAccount` can finish.
 */
export async function ensureGameAccount(userId: number, now = Date.now()): Promise<EnsureResult> {
  const existing = await gameAccountOf(userId);
  if (existing) return { ok: true, account: existing, created: false };
  const member = await q1<{ id: number; name: string; phone: string | null; role: string; status: string }>(
    "SELECT id, name, phone, role, status FROM users WHERE id = ?",
    userId,
  );
  if (!member || member.role !== "member" || member.status === "closed") return { ok: false, error: "member" };
  const r = await withLock(
    `pussymobi:game-account:${userId}`,
    async (): Promise<EnsureResult> => {
      const again = await gameAccountOf(userId);
      if (again) return { ok: true, account: again, created: false };
      let lastError = "";
      for (let attempt = 0; attempt < 3; attempt++) {
        let username: string;
        try {
          username = await randomUserName();
        } catch (error) {
          return { ok: false, error: "api", message: error instanceof Error ? error.message : String(error) };
        }
        const password = newGamePassword();
        const sealed = sealPassword(userId, password);
        const inserted = await run(
          "INSERT IGNORE INTO game_accounts (user_id, username, password_enc, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)",
          userId,
          username,
          sealed,
          now,
          now,
        );
        if (inserted.changes === 0) {
          // Taken locally (another member got this name) or this member got one meanwhile.
          const mine = await gameAccountOf(userId);
          if (mine) return { ok: true, account: mine, created: false };
          continue;
        }
        try {
          await addPlayer({ username, password, name: `M${userId}`, tel: member.phone ?? "", memo: `uid ${userId}` });
          return { ok: true, account: (await gameAccountOf(userId))!, created: true };
        } catch (error) {
          await run("DELETE FROM game_accounts WHERE user_id = ? AND username = ?", userId, username);
          lastError = error instanceof Error ? error.message : String(error);
          // -1: the name was taken on pussy888 between RandomUserName and addUser; try another.
          if (error instanceof Pussy888Error && error.kind === "api" && error.code === -1) continue;
          return { ok: false, error: "api", message: lastError };
        }
      }
      return { ok: false, error: "api", message: lastError || "no free username" };
    },
    10,
  );
  return r.ran ? r.value : { ok: false, error: "busy" };
}

/**
 * Make sure pussy888 has the account this site recorded (after a crash between writing the row and
 * creating the player). Returns whether the account exists there now.
 */
export async function repairGameAccount(userId: number): Promise<boolean> {
  const account = await gameAccountOf(userId);
  if (!account) return false;
  if (await getUser(account.username)) return true;
  const password = openPassword(userId, account.password_enc) ?? newGamePassword();
  await addPlayer({ username: account.username, password, name: `M${userId}`, memo: `uid ${userId}` });
  if (!openPassword(userId, account.password_enc)) {
    await run("UPDATE game_accounts SET password_enc = ?, updated_at = ? WHERE user_id = ?", sealPassword(userId, password), Date.now(), userId);
  }
  return true;
}

/** The password the member signs in to the pussy888 app with, or null when it cannot be read. */
export async function gamePasswordOf(userId: number): Promise<string | null> {
  const account = await gameAccountOf(userId);
  return account ? openPassword(userId, account.password_enc) : null;
}

export type PasswordResult = { ok: true; password: string } | { ok: false; error: "none" | "unreadable" | "api"; message?: string };

/** Set a new password on pussy888 (a made-up one unless given) and keep it. */
export async function setGamePassword(userId: number, password = newGamePassword(), now = Date.now()): Promise<PasswordResult> {
  const account = await gameAccountOf(userId);
  if (!account) return { ok: false, error: "none" };
  const old = openPassword(userId, account.password_enc);
  if (!old) return { ok: false, error: "unreadable" };
  try {
    await changePassword(account.username, old, password, { name: `M${userId}`, memo: `uid ${userId}` });
  } catch (error) {
    return { ok: false, error: "api", message: error instanceof Error ? error.message : String(error) };
  }
  await run("UPDATE game_accounts SET password_enc = ?, updated_at = ? WHERE user_id = ?", sealPassword(userId, password), now, userId);
  return { ok: true, password };
}

/** Lock or unlock the account on pussy888 (a locked player cannot sign in to the app). */
export async function setGameAccountEnabled(userId: number, enabled: boolean, now = Date.now()): Promise<{ ok: true } | { ok: false; error: "none" | "api"; message?: string }> {
  const account = await gameAccountOf(userId);
  if (!account) return { ok: false, error: "none" };
  try {
    const after = await setPlayerEnabled(account.username, enabled);
    await run("UPDATE game_accounts SET status = ?, updated_at = ? WHERE user_id = ?", after ? "active" : "disabled", now, userId);
    return after === enabled ? { ok: true } : { ok: false, error: "api", message: "pussy888 did not change the account" };
  } catch (error) {
    return { ok: false, error: "api", message: error instanceof Error ? error.message : String(error) };
  }
}
