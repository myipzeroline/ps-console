import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Members sign in to the pussy888 app with the password this site set for them, so it is kept,
 * encrypted with AES-256-GCM under GAME_SECRET_KEY (the same value in the back office and the member
 * site). The user id is authenticated with it, so a stored password cannot be moved to another member.
 *
 * Shared verbatim with the member site (../pussymobi/src/server/game-secret.ts).
 */

const IV = 12;
const TAG = 16;

/** The 32-byte key behind GAME_SECRET_KEY, or null when it is unset or too short (payment-gateway secrets derive their own key from it). */
export function masterKey(): Buffer | null {
  const raw = process.env.GAME_SECRET_KEY?.trim();
  if (!raw) return null;
  // 64 hex characters are used as they are; anything else (at least 32 characters) is hashed.
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  return raw.length >= 32 ? createHash("sha256").update(raw).digest() : null;
}

export const gameSecretReady = () => masterKey() !== null;

export function sealPassword(userId: number, password: string): string {
  const k = masterKey();
  if (!k) throw new Error("GAME_SECRET_KEY is not set (64 hex characters: openssl rand -hex 32)");
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", k, iv).setAAD(Buffer.from(`game:${userId}`));
  const body = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

/** The password, or null when it cannot be read (no key, another key, or tampered). */
export function openPassword(userId: number, sealed: string | null): string | null {
  const k = masterKey();
  if (!k || !sealed?.startsWith("v1.")) return null;
  try {
    const bytes = Buffer.from(sealed.slice(3), "base64");
    const decipher = createDecipheriv("aes-256-gcm", k, bytes.subarray(0, IV), { authTagLength: TAG })
      .setAAD(Buffer.from(`game:${userId}`))
      .setAuthTag(bytes.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const DIGIT = "23456789";

/**
 * A password for the pussy888 app: 9 characters, upper and lower case letters and digits, nothing
 * that reads alike (0/O, 1/l/I), so a member can type it from the screen.
 */
export function newGamePassword(): string {
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(UPPER), pick(LOWER), pick(LOWER), ...Array.from({ length: 6 }, () => pick(DIGIT))];
  return chars.join("");
}

/** What the member site and the back office accept when someone picks a game password by hand. */
export const GAME_PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{6,16}$/;
