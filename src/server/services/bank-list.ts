import "server-only";
import { moveInBankList, setBankOn } from "@/domain/banks";
import { audit } from "./audit";
import { getSetting, setSetting } from "./settings";

/** The bank list page: which banks members may pick when linking their account, and in what order. */

type Actor = { id: number; ip: string | null };
export type BankListError = "unknown" | "lastOne";

export async function switchBank(code: string, on: boolean, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: BankListError }> {
  const before = await getSetting("banks");
  const next = setBankOn(before, code, on);
  if (!next) return { ok: false, error: "unknown" };
  // With nothing on, no member could link an account (and so could not withdraw).
  if (next.length === 0) return { ok: false, error: "lastOne" };
  await setSetting("banks", { ...before, on: next }, now);
  await audit(actor.id, "banklist.update", `banklist:${code}`, { before: { on: before.on.includes(code) }, after: { on } }, now, actor.ip);
  return { ok: true };
}

export async function moveBank(code: string, dir: -1 | 1, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: BankListError }> {
  const before = await getSetting("banks");
  const order = moveInBankList(before, code, dir);
  if (!order) return { ok: false, error: "unknown" };
  await setSetting("banks", { ...before, order }, now);
  await audit(actor.id, "banklist.update", `banklist:${code}`, { after: { moved: dir < 0 ? "up" : "down", position: order.indexOf(code) + 1 } }, now, actor.ip);
  return { ok: true };
}
