/*
 * Messages to the staff's Telegram chats (Bot API, HTML) about deposits matched from bank notifications,
 * and money staff should look at. Thai, like the staff. Pure: the sending lives in server/services/telegram.ts.
 */
import { formatBaht } from "@/core/rules/money";
import { bkkParts, formatClock, formatThaiDate } from "@/core/rules/time";
import type { ReviewReason } from "./bank-notices";
import { maskPhone } from "./banks";

export const isBotToken = (v: unknown): v is string => typeof v === "string" && /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/.test(v);
export const isChatId = (v: unknown): v is string => typeof v === "string" && (/^-?\d{5,20}$/.test(v) || /^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v));

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const e = escapeHtml;
const money = (satang: number) => `฿${formatBaht(satang)}`;
const ref = (id: number) => `#DP${String(id).padStart(6, "0")}`;
const when = (ms: number) => `${formatThaiDate(ms)} ${formatClock(ms)}`;
const seconds = (ms: number) => `${formatClock(ms)}:${String(bkkParts(ms).ss).padStart(2, "0")}`;
const account = (a: { bank: string; hint: string; name: string }) => `${a.bank.toUpperCase()} ${e(a.hint)}${a.name ? ` (${e(a.name)})` : ""}`;

export function creditedText(d: {
  depositId: number;
  amount: number;
  bonus: number;
  phone: string | null;
  member: string;
  account: { bank: string; hint: string; name: string };
  /** the bank's time of the transfer */
  bankAt: number | null;
  creditedAt: number;
  late: boolean;
}): string {
  return [
    `✅ <b>ฝากเงินเข้าอัตโนมัติ</b> ${ref(d.depositId)}`,
    `ยอด <b>${money(d.amount)}</b>${d.bonus > 0 ? ` + โบนัส ${money(d.bonus)}` : ""}`,
    `สมาชิก ${e(maskPhone(d.phone))}${d.member ? ` ${e(d.member)}` : ""}`,
    `เข้าบัญชี ${account(d.account)}`,
    `${d.bankAt !== null ? `เวลาโอน ${when(d.bankAt)} · ` : ""}เครดิตเข้า ${seconds(d.creditedAt)}`,
    ...(d.late ? ["โอนหลังรายการหมดเวลา ระบบจับคู่ให้เพราะยอดนี้ยังไม่มีรายการอื่นใช้"] : []),
  ].join("\n");
}

/** A notice that matched a deposit staff had already credited from its slip: nothing more was credited. */
export function linkedText(d: { depositId: number; amount: number; account: { bank: string; hint: string; name: string } }): string {
  return [
    `🔗 <b>เงินเข้าตรงกับรายการที่อนุมัติแล้ว</b> ${ref(d.depositId)}`,
    `ยอด ${money(d.amount)} เข้าบัญชี ${account(d.account)}`,
    "เจ้าหน้าที่อนุมัติจากสลิปก่อนแจ้งเตือนมาถึง ระบบผูกไว้ให้ ไม่เติมเครดิตซ้ำ",
  ].join("\n");
}

export const REVIEW_REASONS: Record<ReviewReason, string> = {
  unreadable: "อ่านแจ้งเตือนเงินเข้าได้ไม่ครบ",
  unknown_account: "เลขบัญชีในแจ้งเตือนไม่ตรงกับบัญชีรับเงินที่ตั้งไว้",
  ambiguous_account: "เลขบัญชีในแจ้งเตือนตรงกับบัญชีรับเงินมากกว่าหนึ่งบัญชี",
  no_deposit: "ไม่มีรายการฝากที่ตรงกับยอดนี้",
  round_amount: "โอนยอดเต็มโดยไม่มีทศนิยม",
  amount_mismatch: "ยอดโอนไม่ตรงกับรายการฝาก",
  double_payment: "โอนซ้ำ รายการฝากนี้ได้รับเงินแล้ว",
  late_payment: "โอนหลังรายการฝากหมดเวลา ถูกยกเลิก หรือถูกปฏิเสธ",
  before_deposit: "เงินเข้าก่อนสร้างรายการฝาก",
  ambiguous: "มีรายการฝากยอดเดียวกันมากกว่าหนึ่งรายการ",
  sender_mismatch: "บัญชีผู้โอนไม่ตรงกับบัญชีที่สมาชิกผูกไว้",
};

export function reviewText(d: {
  reason: ReviewReason;
  amount: number | null;
  account: { bank: string; hint: string; name: string } | null;
  bankAt: number | null;
  from: { name: string; account: string; bank: string } | null;
  suggested: { depositId: number; amount: number; phone: string | null } | null;
}): string {
  return [
    `⚠️ <b>เงินเข้ารอตรวจ</b>: ${REVIEW_REASONS[d.reason]}`,
    `${d.amount !== null ? `ยอด <b>${money(d.amount)}</b>` : "ยอด -"}${d.account ? ` เข้าบัญชี ${account(d.account)}` : ""}${d.bankAt !== null ? ` · เวลาโอน ${when(d.bankAt)}` : ""}`,
    ...(d.from ? [`จาก ${e([d.from.name, d.from.account, d.from.bank].filter(Boolean).join(" "))}`] : []),
    ...(d.suggested ? [`รายการที่น่าจะเป็น ${ref(d.suggested.depositId)} ${money(d.suggested.amount)} สมาชิก ${e(maskPhone(d.suggested.phone))}`] : []),
    "ตรวจและผูกกับรายการฝากได้ที่หลังบ้าน › เงินเข้าจาก LINE",
  ].join("\n");
}

export function staffText(d: { action: "link" | "dismiss"; staff: string; amount: number | null; depositId: number | null; reason: string }): string {
  const amount = d.amount !== null ? money(d.amount) : "-";
  return [
    d.action === "link"
      ? `🧾 <b>${e(d.staff)}</b> ผูกเงินเข้า ${amount} กับรายการ ${d.depositId !== null ? ref(d.depositId) : "-"}`
      : `🗂 <b>${e(d.staff)}</b> ปิดเงินเข้า ${amount} โดยไม่ผูกกับรายการฝาก`,
    `เหตุผล: ${e(d.reason)}`,
  ].join("\n");
}

/** Waits between tries of one message: 5 s, doubling, at most ten minutes. */
export function retryDelay(attempts: number): number {
  return Math.min(10 * 60_000, 5_000 * 2 ** Math.max(0, attempts - 1));
}

/** A message that failed this many times stays failed (shown on the Telegram page). */
export const GIVE_UP_AFTER = 20;
