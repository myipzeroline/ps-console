import "server-only";
import { getAgent, pussy888Ready } from "@/server/pussy888";

/**
 * Credit goes into a member's game out of the pussy888 agent's own credit, so before staff credit a
 * member, the agent must hold enough. Without pussy888 set up there is nothing to check.
 */

/** The last reading from pussy888, shared by every staff screen of this process. */
let last: { at: number; value: number } | { at: number; failed: true } | null = null;
let reading: Promise<number | null> | null = null;
/** After a failed reading, screens wait this long before pussy888 is asked again. */
const RETRY_AFTER = 10_000;

/** Ask pussy888 and keep the answer (or the failure) as the shared reading, timed `at`. */
async function read(at: number): Promise<number> {
  try {
    const value = (await getAgent()).balance;
    last = { at, value };
    return value;
  } catch (error) {
    last = { at, failed: true };
    throw error;
  }
}

/** The agent's credit in satang, read fresh; null without pussy888; throws when pussy888 cannot be asked. */
export async function agentCredit(): Promise<number | null> {
  if (!pussy888Ready()) return null;
  return read(Date.now());
}

/**
 * The agent's credit for staff screens (the header, the finance and pussy888 pages): one reading at
 * most `maxAgeMs` old, shared by every open tab, so pussy888 is asked once a period however many staff
 * are watching. Screens asking together share the same request. Approvals use agentCredit (fresh).
 */
export async function agentCreditShown(maxAgeMs = 20_000, now = Date.now()): Promise<number | null> {
  if (!pussy888Ready()) return null;
  if (last && "value" in last && now - last.at < maxAgeMs) return last.value;
  if (last && "failed" in last && now - last.at < RETRY_AFTER) throw new Error("pussy888 could not be asked");
  reading ??= read(now).finally(() => {
    reading = null;
  });
  return reading;
}

export type AgentCover = { ok: true } | { ok: false; reason: "short"; left: number } | { ok: false; reason: "unknown" };

/** Can the agent cover `need` (satang) going into a member's game now? */
export async function agentCovers(need: number): Promise<AgentCover> {
  let left: number | null;
  try {
    left = await agentCredit();
  } catch {
    return { ok: false, reason: "unknown" };
  }
  if (left === null || left >= need) return { ok: true };
  return { ok: false, reason: "short", left };
}

/** Low: under ฿10,000, or under what is waiting to be approved. */
export const agentLow = (left: number, waiting: number) => left < Math.max(10_000_00, waiting);

/** The agent's credit as the header shows it; null without pussy888. */
export type AgentView = { state: "ok"; left: number; low: boolean } | { state: "unknown" } | null;

/** The shared reading for the header, judged against the deposits waiting (satang) to be approved. */
export async function agentView(waiting: number): Promise<AgentView> {
  try {
    const left = await agentCreditShown();
    return left === null ? null : { state: "ok", left, low: agentLow(left, waiting) };
  } catch {
    return { state: "unknown" };
  }
}
