import { beforeEach, describe, expect, test, vi } from "vitest";

const p888 = vi.hoisted(() => ({ ready: true, balance: 750_00, fail: false, calls: 0 }));
vi.mock("@/server/pussy888", () => ({
  pussy888Ready: () => p888.ready,
  getAgent: vi.fn(async () => {
    p888.calls++;
    await new Promise((r) => setTimeout(r, 5));
    if (p888.fail) throw new Error("pussy888 is down");
    return { balance: p888.balance, credits: p888.balance / 10 };
  }),
}));

/** A fresh copy of the module: its shared reading starts empty. */
const load = async () => {
  vi.resetModules();
  return import("./agent-credit");
};

beforeEach(() => {
  Object.assign(p888, { ready: true, balance: 750_00, fail: false, calls: 0 });
});

describe("the agent credit staff screens show", () => {
  test("every screen within 20 seconds shares one reading: pussy888 is asked once, even by screens asking together", async () => {
    const { agentCreditShown } = await load();
    const t0 = 1_000_000;
    const [a, b] = await Promise.all([agentCreditShown(20_000, t0), agentCreditShown(20_000, t0)]);
    expect([a, b]).toEqual([750_00, 750_00]);
    expect(await agentCreditShown(20_000, t0 + 19_000)).toBe(750_00);
    expect(p888.calls).toBe(1);
  });

  test("after 20 seconds the next screen reads pussy888 again", async () => {
    const { agentCreditShown } = await load();
    await agentCreditShown(20_000, 1_000_000);
    p888.balance = 500_00;
    expect(await agentCreditShown(20_000, 1_000_000 + 20_001)).toBe(500_00);
    expect(p888.calls).toBe(2);
  });

  test("approving a deposit reads fresh, and screens then show that reading", async () => {
    const { agentCredit, agentCreditShown } = await load();
    await agentCreditShown(20_000, Date.now());
    p888.balance = 120_00;
    expect(await agentCredit()).toBe(120_00);
    expect(await agentCreditShown(20_000, Date.now())).toBe(120_00);
    expect(p888.calls).toBe(2);
  });

  test("when pussy888 cannot be asked, screens are told so and it is asked again only after 10 seconds", async () => {
    const { agentCreditShown } = await load();
    p888.fail = true;
    await expect(agentCreditShown(20_000, 1_000_000)).rejects.toThrow();
    await expect(agentCreditShown(20_000, 1_000_000 + 9_000)).rejects.toThrow();
    expect(p888.calls).toBe(1);
    p888.fail = false;
    expect(await agentCreditShown(20_000, 1_000_000 + 10_001)).toBe(750_00);
    expect(p888.calls).toBe(2);
  });

  test("without pussy888 set up there is no credit to show, and nothing is asked", async () => {
    const { agentCreditShown } = await load();
    p888.ready = false;
    expect(await agentCreditShown()).toBeNull();
    expect(p888.calls).toBe(0);
  });
});
