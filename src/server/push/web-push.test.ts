import { createECDH, createPublicKey, verify } from "node:crypto";
import { describe, expect, test } from "vitest";
import { encryptPayload, isPushEndpoint, vapidHeader, vapidKeysValid } from "./web-push";

const b64 = (s: string) => Buffer.from(s, "base64url");

// RFC 8291, section 5 and appendix A: the worked example, value for value.
const RFC = {
  plaintext: b64("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"),
  asPrivate: b64("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: b64("DGv6ra1nlYgDCS1FRnbzlw"),
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  header: b64("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"),
  ciphertext: b64("8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"),
};

describe("web push encryption (RFC 8291, aes128gcm)", () => {
  test("the RFC's example comes out byte for byte: the 86-octet header, then the ciphertext", () => {
    const body = encryptPayload(RFC.plaintext, { p256dh: RFC.uaPublic, auth: RFC.auth }, { salt: RFC.salt, serverPrivateKey: RFC.asPrivate });
    expect(body.subarray(0, 86).equals(RFC.header)).toBe(true);
    expect(body.subarray(86).equals(RFC.ciphertext)).toBe(true);
  });

  test("every message gets a fresh salt and server key, so two of the same text never look alike", () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const keys = { p256dh: ua.getPublicKey().toString("base64url"), auth: Buffer.alloc(16, 7).toString("base64url") };
    const a = encryptPayload(Buffer.from("hello"), keys);
    const b = encryptPayload(Buffer.from("hello"), keys);
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false);
    expect(a.length).toBe(86 + 5 + 1 + 16);
  });

  test("refuses a key that is not a P-256 point or an auth secret of the wrong size", () => {
    expect(() => encryptPayload(Buffer.from("x"), { p256dh: "AAAA", auth: RFC.auth })).toThrow();
    expect(() => encryptPayload(Buffer.from("x"), { p256dh: RFC.uaPublic, auth: "AAAA" })).toThrow();
  });
});

describe("VAPID (RFC 8292)", () => {
  const server = createECDH("prime256v1");
  server.generateKeys();
  const vapid = {
    publicKey: server.getPublicKey().toString("base64url"),
    privateKey: server.getPrivateKey().toString("base64url"),
    subject: "https://pussykh.com/",
  };

  test("signs a token for the push service's origin, for at most a day, that the public key verifies", () => {
    const now = Date.UTC(2026, 11, 14, 8);
    const header = vapidHeader("https://fcm.googleapis.com/fcm/send/abc:def", vapid, now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, head, claims, signature, k] = m!;
    expect(k).toBe(vapid.publicKey);
    expect(JSON.parse(b64(head).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    const c = JSON.parse(b64(claims).toString());
    expect(c.aud).toBe("https://fcm.googleapis.com");
    expect(c.sub).toBe("https://pussykh.com/");
    expect(c.exp - now / 1000).toBeGreaterThan(0);
    expect(c.exp - now / 1000).toBeLessThanOrEqual(24 * 3600);
    const point = b64(vapid.publicKey);
    const key = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
      format: "jwk",
    });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, b64(signature))).toBe(true);
  });

  test("keys are checked before use: a public key from another pair is refused", () => {
    expect(vapidKeysValid(vapid)).toBe(true);
    const other = createECDH("prime256v1");
    other.generateKeys();
    expect(vapidKeysValid({ ...vapid, publicKey: other.getPublicKey().toString("base64url") })).toBe(false);
    expect(vapidKeysValid({ ...vapid, privateKey: "short" })).toBe(false);
  });
});

describe("push endpoints", () => {
  test("only the browsers' push services, over https", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QGuQyavXutnMH",
      "https://db5p.notify.windows.com/w/?token=abc",
    ])
      expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "https://169.254.169.254/latest",
      "not a url",
    ])
      expect(isPushEndpoint(bad), bad).toBe(false);
  });
});
