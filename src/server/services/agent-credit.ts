import "server-only";
import { getAgent, pussy888Ready } from "@/server/pussy888";

/**
 * Credit goes into a member's game out of the pussy888 agent's own credit, so before staff credit a
 * member, the agent must hold enough. Without pussy888 set up there is nothing to check.
 */

/** The agent's credit in satang; null without pussy888; throws when pussy888 cannot be asked. */
export async function agentCredit(): Promise<number | null> {
  if (!pussy888Ready()) return null;
  return (await getAgent()).balance;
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
