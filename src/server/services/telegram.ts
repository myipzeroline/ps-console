import "server-only";
import { GIVE_UP_AFTER, isBotToken, isChatId, retryDelay } from "@/domain/telegram";
import { q, q1, run } from "@/server/db";
import { gameSecretReady } from "@/server/game-secret";
import { openBotToken, sealBotToken } from "@/server/telegram-secret";
import { audit } from "./audit";
import { getSetting, setSetting } from "./settings";

/**
 * The staff's Telegram chats (Telegram page): deposits matched from bank notifications go to one chat,
 * money staff should look at to the other (or the same). Messages wait in telegram_outbox and the scheduler
 * sends them, trying again until Telegram takes them, so a slow or failing Telegram never loses one and
 * never holds up crediting. Each message is queued once (its dedupe key).
 */

export type TelegramChat = "matched" | "alerts";
type Actor = { id: number; ip: string | null };

async function config(): Promise<{ token: string; chats: Record<TelegramChat, string> } | null> {
  const s = await getSetting("telegram");
  const token = s.enabled ? openBotToken(s.token) : null;
  if (!token || !isChatId(s.matchedChat)) return null;
  return { token, chats: { matched: s.matchedChat, alerts: isChatId(s.alertsChat) ? s.alertsChat : s.matchedChat } };
}

/** Queue a message when Telegram is set up. Call it inside the transaction that decided it, so both stand or fall together. */
export async function queueTelegram(chat: TelegramChat, dedupe: string, text: string, now = Date.now()) {
  if (!(await config())) return;
  await run(
    "INSERT IGNORE INTO telegram_outbox (chat, dedupe, text, status, attempts, next_at, created_at) VALUES (?, ?, ?, 'pending', 0, ?, ?)",
    chat,
    dedupe.slice(0, 80),
    text.slice(0, 4000),
    now,
    now,
  );
}

type Sent = { ok: true } | { ok: false; error: string; retryAfter: number | null };

/** One message through the Bot API. The token never appears in what is returned or logged. */
export async function sendTelegramMessage(token: string, chatId: string, text: string): Promise<Sent> {
  const hide = (s: string) => s.split(token).join("…");
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; parameters?: { retry_after?: number } } | null;
    if (res.ok && body?.ok) return { ok: true };
    return { ok: false, error: hide(`${res.status} ${body?.description ?? res.statusText}`).slice(0, 250), retryAfter: body?.parameters?.retry_after ?? null };
  } catch (error) {
    return { ok: false, error: hide(error instanceof Error ? error.message : String(error)).slice(0, 250), retryAfter: null };
  }
}

/** Send what is due. A failure waits longer each time and stops after GIVE_UP_AFTER tries (the page can send those again). */
export async function sendTelegramTick(now = Date.now()): Promise<number> {
  const cfg = await config();
  if (!cfg) return 0;
  const rows = await q<{ id: number; chat: TelegramChat; text: string; attempts: number }>(
    "SELECT id, chat, text, attempts FROM telegram_outbox WHERE status = 'pending' AND next_at <= ? ORDER BY id LIMIT 20",
    now,
  );
  let sent = 0;
  for (const r of rows) {
    const result = await sendTelegramMessage(cfg.token, cfg.chats[r.chat] ?? cfg.chats.matched, r.text);
    const attempts = Number(r.attempts) + 1;
    const at = Date.now();
    if (result.ok) {
      await run("UPDATE telegram_outbox SET status = 'sent', sent_at = ?, attempts = ?, error = NULL WHERE id = ?", at, attempts, r.id);
      sent++;
      continue;
    }
    const wait = result.retryAfter ? result.retryAfter * 1000 : retryDelay(attempts);
    await run(
      "UPDATE telegram_outbox SET status = ?, attempts = ?, next_at = ?, error = ? WHERE id = ?",
      attempts >= GIVE_UP_AFTER ? "failed" : "pending",
      attempts,
      at + wait,
      result.error,
      r.id,
    );
    // Telegram asked to slow down: the rest wait for the next round.
    if (result.retryAfter) break;
  }
  return sent;
}

/** The Telegram page: the settings without the token, and how the queue stands. */
export async function telegramView() {
  const s = await getSetting("telegram");
  const counts = await q<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM telegram_outbox WHERE status <> 'sent' GROUP BY status").catch(
    () => [],
  );
  const last = await q1<{ error: string | null; attempts: number; created_at: number }>(
    "SELECT error, attempts, created_at FROM telegram_outbox WHERE status <> 'sent' AND error IS NOT NULL ORDER BY id DESC LIMIT 1",
  ).catch(() => undefined);
  const n = (status: string) => Number(counts.find((c) => c.status === status)?.n ?? 0);
  return {
    enabled: s.enabled,
    hasToken: !!s.token,
    tokenReadable: !!openBotToken(s.token),
    matchedChat: s.matchedChat,
    alertsChat: s.alertsChat,
    keyReady: gameSecretReady(),
    waiting: n("pending"),
    failed: n("failed"),
    lastError: last?.error ?? null,
  };
}

export type TelegramInput = { enabled: boolean; token: string; clearToken: boolean; matchedChat: string; alertsChat: string };
export type TelegramError = "token" | "chat" | "alertsChat" | "noKey" | "needToken";

export async function saveTelegram(input: TelegramInput, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: TelegramError }> {
  const before = await getSetting("telegram");
  const typed = String(input?.token ?? "").trim();
  const matchedChat = String(input?.matchedChat ?? "").trim();
  const alertsChat = String(input?.alertsChat ?? "").trim();
  const enabled = input?.enabled === true;
  if (typed && !isBotToken(typed)) return { ok: false, error: "token" };
  if ((matchedChat || enabled) && !isChatId(matchedChat)) return { ok: false, error: "chat" };
  if (alertsChat && !isChatId(alertsChat)) return { ok: false, error: "alertsChat" };
  let token = input?.clearToken === true ? null : before.token;
  if (typed) {
    if (!gameSecretReady()) return { ok: false, error: "noKey" };
    token = sealBotToken(typed);
  }
  if (enabled && !openBotToken(token)) return { ok: false, error: "needToken" };
  await setSetting("telegram", { enabled, token, matchedChat, alertsChat }, now);
  const shown = (t: string | null, changed: boolean) => (changed ? "changed" : t ? "set" : "none");
  await audit(
    actor.id,
    "telegram.update",
    "settings:telegram",
    {
      before: { enabled: before.enabled, matchedChat: before.matchedChat, alertsChat: before.alertsChat, token: shown(before.token, false) },
      after: { enabled, matchedChat, alertsChat, token: shown(token, !!typed || (input?.clearToken === true && !!before.token)) },
    },
    now,
    actor.ip,
  );
  return { ok: true };
}

/** A test message to each chat, straight away (not queued): with the token just typed, or the stored one. */
export async function testTelegram(input: { token: string; matchedChat: string; alertsChat: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await getSetting("telegram");
  const typed = String(input?.token ?? "").trim();
  if (typed && !isBotToken(typed)) return { ok: false, error: "token" };
  const token = typed || openBotToken(s.token);
  if (!token) return { ok: false, error: "needToken" };
  const matched = String(input?.matchedChat ?? "").trim();
  const alerts = String(input?.alertsChat ?? "").trim() || matched;
  if (!isChatId(matched)) return { ok: false, error: "chat" };
  if (!isChatId(alerts)) return { ok: false, error: "alertsChat" };
  for (const [chat, what] of [
    ...new Map([
      [matched, "รายการฝากที่จับคู่แล้ว"],
      [alerts, matched === alerts ? "รายการฝากที่จับคู่แล้ว และเงินเข้ารอตรวจ" : "เงินเข้ารอตรวจ"],
    ]),
  ]) {
    const r = await sendTelegramMessage(token, chat, `✅ ทดสอบการเชื่อมต่อจาก PussyMobi\nห้องนี้จะได้รับ: ${what}`);
    if (!r.ok) return { ok: false, error: `${chat}: ${r.error}` };
  }
  return { ok: true };
}

/** Messages that gave up go back into the queue (after staff fixed the bot or the chat). */
export async function retryTelegram(now = Date.now()): Promise<number> {
  return (await run("UPDATE telegram_outbox SET status = 'pending', attempts = 0, next_at = ? WHERE status = 'failed'", now)).changes;
}
