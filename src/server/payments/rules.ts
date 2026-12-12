/**
 * Plain rules about payment gateways, safe to import anywhere (no server-only code): which providers
 * exist, how to tell their sandbox keys, and the tester list staff type for a sandbox gateway.
 *
 * Shared verbatim between the back office and the member site (src/server/payments/): change both together.
 */

export const PROVIDER_IDS = ["zerogatepay"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const isProviderId = (v: unknown): v is ProviderId => (PROVIDER_IDS as readonly unknown[]).includes(v);

/** Every provider here marks sandbox API keys with a prefix. */
const SANDBOX_KEY_PREFIX: Record<ProviderId, string> = { zerogatepay: "sandbox_" };

export const isSandboxKey = (provider: ProviderId, apiKey: string) => apiKey.startsWith(SANDBOX_KEY_PREFIX[provider]);

const MAX_TESTERS = 20;

/**
 * Phone numbers allowed to use a sandbox gateway, from what staff typed (commas, spaces or lines
 * between them; dashes and spaces inside a number are fine). Null when an entry is not a phone number.
 */
export function parseTesters(text: string): string[] | null {
  const raw = text.split(/[,;\n]+/).flatMap((chunk) => {
    const compact = chunk.replace(/-/g, "").trim();
    if (!compact) return [];
    const pieces = compact.split(/\s+/);
    // "0812345678 0898765432" is two numbers; "091 111 2222" is one, written in groups.
    return pieces.every((p) => /^\d{9,10}$/.test(p)) ? pieces : [pieces.join("")];
  });
  const out: string[] = [];
  for (const phone of raw) {
    if (!/^\d{9,10}$/.test(phone)) return null;
    if (!out.includes(phone)) out.push(phone);
  }
  return out.length > MAX_TESTERS ? null : out;
}
