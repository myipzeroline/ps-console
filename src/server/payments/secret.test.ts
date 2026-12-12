import { afterEach, beforeEach, expect, test } from "vitest";
import { sealPassword } from "@/server/game-secret";
import { openGatewaySecret, sealGatewaySecret } from "./secret";

const saved = process.env.GAME_SECRET_KEY;
beforeEach(() => {
  process.env.GAME_SECRET_KEY = "ab".repeat(32);
});
afterEach(() => {
  if (saved === undefined) delete process.env.GAME_SECRET_KEY;
  else process.env.GAME_SECRET_KEY = saved;
});

test("a sealed gateway secret opens only for its own gateway and field", () => {
  const sealed = sealGatewaySecret(7, "api_secret", "s3cret-value");
  expect(sealed.startsWith("v1.")).toBe(true);
  expect(sealed).not.toContain("s3cret");
  expect(openGatewaySecret(7, "api_secret", sealed)).toBe("s3cret-value");
  expect(openGatewaySecret(8, "api_secret", sealed)).toBeNull();
  expect(openGatewaySecret(7, "api_key", sealed)).toBeNull();
  expect(openGatewaySecret(7, "api_secret", null)).toBeNull();
  expect(openGatewaySecret(7, "api_secret", "v1.garbage")).toBeNull();
});

test("gateway secrets use their own key, not the game-password key", () => {
  // Same AAD shape cannot collide anyway, but a value sealed for game passwords must never open here.
  const game = sealPassword(7, "pw");
  expect(openGatewaySecret(7, "api_secret", game)).toBeNull();
});

test("without GAME_SECRET_KEY nothing is sealed and nothing opens", () => {
  const sealed = sealGatewaySecret(1, "api_key", "k");
  delete process.env.GAME_SECRET_KEY;
  expect(() => sealGatewaySecret(1, "api_key", "k")).toThrow(/GAME_SECRET_KEY/);
  expect(openGatewaySecret(1, "api_key", sealed)).toBeNull();
});
