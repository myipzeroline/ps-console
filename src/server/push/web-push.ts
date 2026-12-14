import "server-only";
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

/*
 * Web Push from this server to members' phones, with nothing but node:crypto: the message is encrypted for
 * the one browser that subscribed (RFC 8291, aes128gcm), and the request is signed with the site's VAPID key
 * (RFC 8292) so the push service knows who sends it. The keys come from the environment (services/push.ts).
 */

export interface PushKeys {
  /** the browser's P-256 public key, base64url (65 bytes uncompressed) */
  p256dh: string;
  /** the browser's 16-byte auth secret, base64url */
  auth: string;
}

export interface Vapid {
  /** base64url P-256 point (65 bytes) and private scalar (32 bytes) */
  publicKey: string;
  privateKey: string;
  /** a mailto: or https: contact for the push services */
  subject: string;
}

const RECORD_SIZE = 4096;
/** One record: what fits besides the 16-byte tag and the padding delimiter. */
export const MAX_PAYLOAD = RECORD_SIZE - 17;

const b64 = (s: string) => Buffer.from(s, "base64url");

/**
 * The encrypted body for one subscription: salt, record size, the server's one-time public key, then the
 * message and its padding delimiter under AES-128-GCM. `salt` and `serverPrivateKey` are fixed only in tests.
 */
export function encryptPayload(plaintext: Uint8Array, keys: PushKeys, fixed: { salt?: Buffer; serverPrivateKey?: Buffer } = {}): Buffer {
  const uaPublic = b64(keys.p256dh);
  const authSecret = b64(keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("push: bad p256dh");
  if (authSecret.length !== 16) throw new Error("push: bad auth secret");
  if (plaintext.length > MAX_PAYLOAD) throw new Error("push: message too long");
  const ecdh = createECDH("prime256v1");
  if (fixed.serverPrivateKey) ecdh.setPrivateKey(fixed.serverPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", secret, authSecret, keyInfo, 32));
  const salt = fixed.salt ?? randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const sealed = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(plaintext), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, sealed]);
}

function vapidPrivateKey(v: Vapid) {
  const point = b64(v.publicKey);
  return createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: v.privateKey, x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
    format: "jwk",
  });
}

/** Whether the pair is a real P-256 key pair (the public key belongs to the private one). */
export function vapidKeysValid(v: Pick<Vapid, "publicKey" | "privateKey">): boolean {
  try {
    const d = b64(v.privateKey);
    const point = b64(v.publicKey);
    if (d.length !== 32 || point.length !== 65 || point[0] !== 4) return false;
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(d);
    return ecdh.getPublicKey().equals(point);
  } catch {
    return false;
  }
}

/** The Authorization header for one push service: a token for its origin, good for 12 hours. */
export function vapidHeader(endpoint: string, v: Vapid, now = Date.now()): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${enc({ typ: "JWT", alg: "ES256" })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key: vapidPrivateKey(v), dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${signature.toString("base64url")}, k=${v.publicKey}`;
}

/** The browsers' push services (Chrome and Android, Firefox, Safari and iPhone, Edge). Nothing else is ever called. */
const PUSH_HOST =
  /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && u.port === "" && PUSH_HOST.test(u.hostname) && endpoint.length <= 700;
  } catch {
    return false;
  }
}

export type PushSent = { ok: true } | { ok: false; gone: boolean; retryAfter: number | null; error: string };

/**
 * Deliver one message to one subscription. `gone`: the push service says the subscription no longer exists
 * (the member turned notifications off or the browser dropped it), so it should be forgotten.
 */
export async function sendWebPush(
  sub: PushKeys & { endpoint: string },
  message: object,
  v: Vapid,
  opts: { ttl?: number; urgency?: "normal" | "high"; topic?: string } = {},
): Promise<PushSent> {
  if (!isPushEndpoint(sub.endpoint)) return { ok: false, gone: true, retryAfter: null, error: "not a push service" };
  let body: Buffer;
  try {
    body = encryptPayload(Buffer.from(JSON.stringify(message)), sub);
  } catch (error) {
    return { ok: false, gone: true, retryAfter: null, error: error instanceof Error ? error.message : "encrypt" };
  }
  try {
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        TTL: String(opts.ttl ?? 86_400),
        Urgency: opts.urgency ?? "normal",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Authorization: vapidHeader(sub.endpoint, v),
        ...(opts.topic ? { Topic: opts.topic.replace(/[^\w-]/g, "").slice(0, 32) } : {}),
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (res.ok) return { ok: true };
    const text = await res.text().catch(() => "");
    const retryAfter = Number(res.headers.get("retry-after"));
    return {
      ok: false,
      gone: res.status === 404 || res.status === 410,
      retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      error: `${res.status} ${text}`.trim().slice(0, 200),
    };
  } catch (error) {
    return { ok: false, gone: false, retryAfter: null, error: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
  }
}
