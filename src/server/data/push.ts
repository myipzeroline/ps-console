import "server-only";
import { io } from "next/cache";
import { pushView, type PushView } from "@/server/services/push";
import { requireEmployee } from "@/server/session";

/** The phone notifications page: whether push is set up, who has it on, the queue, and the broadcasts sent. */
export async function getPushPage(): Promise<PushView> {
  await requireEmployee("promotions.manage");
  await io();
  return pushView();
}
