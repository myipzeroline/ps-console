/**
 * UUID version 7 (RFC 9562) for the references this system makes (payment-gateway requests, payouts,
 * pussy888 credit orders): the first 48 bits are the Unix time in milliseconds, so references sort by
 * when they were made and show it; the other 74 are random. Pure: the time and random bytes may be passed.
 * The member site keeps the same function (src/lib/uuid.ts).
 */
export function uuidv7(now = Date.now(), random: Uint8Array = crypto.getRandomValues(new Uint8Array(10))): string {
  const b = new Uint8Array(16);
  let t = Math.max(0, Math.floor(now));
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b.set(random.subarray(0, 10), 6);
  b[6] = 0x70 | (b[6] & 0x0f); // version 7
  b[8] = 0x80 | (b[8] & 0x3f); // RFC 9562 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The same UUID in 32 letters and digits, for systems that take nothing else (pussy888's order ids). */
export const compactUuid = (id: string) => id.replace(/-/g, "");

const COMPACT = /^[0-9a-f]{32}$/;
const CANONICAL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The forms a typed reference may be stored in: a UUID in either form (with or without hyphens, any
 * case) gives both; anything else is only itself, trimmed.
 */
export function uuidForms(typed: string): string[] {
  const v = typed.trim();
  const lower = v.toLowerCase();
  if (CANONICAL.test(lower)) return [lower, compactUuid(lower)];
  if (COMPACT.test(lower)) return [lower, `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`];
  return [v];
}
