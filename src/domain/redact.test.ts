import { describe, expect, test } from "vitest";
import { redact } from "./redact";

describe("pussy888's messages as staff see them", () => {
  test("addresses, servers and the agent's account are masked; the rest of the message stays readable", () => {
    expect(redact("getaddrinfo ENOTFOUND api.game-provider.example", ["demoagent01"])).toBe("getaddrinfo ENOTFOUND •••");
    expect(redact("getOrder: request to http://api2.game-provider.example/ashx/order.ashx failed", [])).toBe("getOrder: request to ••• failed");
    expect(redact("connect ECONNREFUSED 103.21.4.9:443", [])).toBe("connect ECONNREFUSED •••");
    expect(redact("agent demoagent01 not found", ["demoagent01"])).toBe("agent ••• not found");
  });

  test("ordinary answers are left as they are", () => {
    expect(redact("Insufficient balance", ["demoagent01"])).toBe("Insufficient balance");
    expect(redact("pussy888 has no such order", ["demoagent01"])).toBe("pussy888 has no such order");
    expect(redact("HTTP 502", [])).toBe("HTTP 502");
  });

  test("nothing to mask is nothing; empty secrets are ignored", () => {
    expect(redact(null, ["x"])).toBeNull();
    expect(redact("timeout", ["", "  "])).toBe("timeout");
  });
});
