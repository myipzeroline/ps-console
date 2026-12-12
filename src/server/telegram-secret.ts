import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { masterKey } from "@/server/game-secret";

/**
 * The Telegram bot token is stored sealed, like the payment gateways' keys: AES-256-GCM under a key
 * derived (HKDF) from GAME_SECRET_KEY, with the field authenticated. Staff type it in; nothing shows it again.
 */

const IV = 12;
const TAG = 16;
const AAD = Buffer.from("telegram:bot_token");

function key(): Buffer | null {
  const master = masterKey();
  return master ? Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "pussymobi/telegram/v1", 32)) : null;
}

export function sealBotToken(plain: string): string {
  const k = key();
  if (!k) throw new Error("GAME_SECRET_KEY is not set (64 hex characters: openssl rand -hex 32)");
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", k, iv).setAAD(AAD);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

/** The token, or null when none is stored or it cannot be read (no key, another key, tampered). */
export function openBotToken(sealed: string | null | undefined): string | null {
  const k = key();
  if (!k || !sealed?.startsWith("v1.")) return null;
  try {
    const bytes = Buffer.from(sealed.slice(3), "base64");
    if (bytes.length <= IV + TAG) return null;
    const decipher = createDecipheriv("aes-256-gcm", k, bytes.subarray(0, IV), { authTagLength: TAG })
      .setAAD(AAD)
      .setAuthTag(bytes.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
