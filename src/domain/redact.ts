/**
 * Messages from pussy888 (and the network on the way) can carry where the game system lives and whose
 * agent account this is: web addresses, server names and numbers, the agent's name. Staff see the
 * message with those masked; the server log keeps them whole.
 */
const MASK = "•••";
const URL = /\bhttps?:\/\/\S+/gi;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;
const HOST = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?\b/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with addresses and each of `secrets` (e.g. the agent's account) replaced by a mask. */
export function redact(text: string | null, secrets: readonly string[]): string | null {
  if (text === null) return null;
  let out = text.replace(URL, MASK).replace(IP, MASK).replace(HOST, MASK);
  for (const s of secrets.map((x) => x.trim()).filter(Boolean)) out = out.replace(new RegExp(escape(s), "gi"), MASK);
  return out;
}
