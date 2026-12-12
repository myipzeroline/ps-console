import { describe, expect, test } from "vitest";
import { gatewayInputProblem, type GatewayInput } from "./payment-gateways";

const sandbox: GatewayInput = {
  provider: "zerogatepay",
  name: "ZeroGatePay ทดสอบ",
  mode: "sandbox",
  apiKey: "sandbox_0123456789abcdef0123456789abcdef",
  apiSecret: "sandbox_secret_0123456789abcdef0123456789abcdef",
  token: "",
  testers: "0812345678",
  minBaht: 0,
  maxBaht: 0,
  active: true,
  sort: 0,
};
const live: GatewayInput = { ...sandbox, mode: "live", apiKey: "0123456789abcdef0123456789abcdef", apiSecret: "secret_0123456789abcdef0123456789", testers: "" };
const stored = { hasKey: true, hasSecret: true };

describe("gateway form", () => {
  test("accepts a complete sandbox or live gateway", () => {
    expect(gatewayInputProblem(sandbox, null)).toBeNull();
    expect(gatewayInputProblem(live, null)).toBeNull();
  });

  test("keeps sandbox and live keys apart", () => {
    expect(gatewayInputProblem({ ...live, apiKey: sandbox.apiKey }, null)).toBe("keyMode");
    expect(gatewayInputProblem({ ...sandbox, apiKey: live.apiKey }, null)).toBe("keyMode");
  });

  test("needs keys on a new gateway; blank keeps the stored ones", () => {
    expect(gatewayInputProblem({ ...live, apiKey: "" }, null)).toBe("key");
    expect(gatewayInputProblem({ ...live, apiSecret: "  " }, null)).toBe("secret");
    expect(gatewayInputProblem({ ...live, apiKey: "", apiSecret: "" }, stored)).toBeNull();
    expect(gatewayInputProblem({ ...live, apiKey: "", apiSecret: "" }, { hasKey: false, hasSecret: true })).toBe("key");
    expect(gatewayInputProblem({ ...live, apiKey: "short" }, null)).toBe("key");
  });

  test("checks the name, provider and mode", () => {
    expect(gatewayInputProblem({ ...live, name: " " }, null)).toBe("name");
    expect(gatewayInputProblem({ ...live, name: "x".repeat(61) }, null)).toBe("name");
    expect(gatewayInputProblem({ ...live, provider: "paypal" }, null)).toBe("provider");
    expect(gatewayInputProblem({ ...live, mode: "test" }, null)).toBe("mode");
  });

  test("takes a pasted callback token only when it is long and plain", () => {
    expect(gatewayInputProblem({ ...live, token: "short" }, null)).toBe("token");
    expect(gatewayInputProblem({ ...live, token: "has space in it 1234567890" }, null)).toBe("token");
    expect(gatewayInputProblem({ ...live, token: "Dummy_Token-0123456789ab" }, null)).toBeNull();
  });

  test("allows testers on sandbox gateways only, and only phone numbers", () => {
    expect(gatewayInputProblem({ ...live, testers: "0812345678" }, null)).toBe("testers");
    expect(gatewayInputProblem({ ...sandbox, testers: "12ab" }, null)).toBe("testers");
    // A sandbox gateway nobody may use would be pointless: at least one tester.
    expect(gatewayInputProblem({ ...sandbox, testers: "" }, null)).toBe("testers");
  });

  test("wants sensible limits in whole baht", () => {
    expect(gatewayInputProblem({ ...live, minBaht: 500, maxBaht: 100 }, null)).toBe("limits");
    expect(gatewayInputProblem({ ...live, minBaht: -1 }, null)).toBe("limits");
    expect(gatewayInputProblem({ ...live, minBaht: 10.5 }, null)).toBe("limits");
    expect(gatewayInputProblem({ ...live, minBaht: 100, maxBaht: 0 }, null)).toBeNull();
    expect(gatewayInputProblem({ ...live, minBaht: 100, maxBaht: 50_000 }, null)).toBeNull();
  });
});
