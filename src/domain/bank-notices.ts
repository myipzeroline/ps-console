/*
 * Bank notifications read from LINE (the banks' official accounts tell the account holder each time money
 * comes in), and the rules for matching them to deposits. Pure: no database, no clock.
 *
 * A deposit is credited from a notice only when the notice is unambiguous:
 *   - it came from the LINE account the owner bound to that bank account (checked by the caller),
 *   - it is money coming in, read completely (amount and which of our accounts),
 *   - exactly one open deposit of that account asks for that exact amount (satang included) and the money
 *     came after the deposit was made and before it expired (plus a few minutes for slow notifications),
 *   - when the bank names the sender (SCB), the sender is the member's linked account.
 * Anything else is kept for staff with the reason, never guessed.
 */

export const NOTICE_SOURCES = ["scb", "kbank"] as const;
export type NoticeSource = (typeof NOTICE_SOURCES)[number];
export const isNoticeSource = (v: unknown): v is NoticeSource => typeof v === "string" && (NOTICE_SOURCES as readonly string[]).includes(v);

export type IncomingNotice = {
  kind: "incoming";
  /** satang */
  amount: number;
  /** our account as the bank masks it: "X-9909", "xxx-x-x4587-x" */
  accountHint: string;
  /** the bank's own time of the transaction (to the minute), or null when not given */
  at: number | null;
  /** the account's balance after it, satang */
  balance: number | null;
  /** who sent it, when the bank says (SCB); account and bank empty when they could not be read */
  from: { name: string; account: string; bank: string } | null;
};

export type ParsedNotice = IncomingNotice | { kind: "outgoing" } | { kind: "other" } | { kind: "unreadable" };

const BKK_MS = 7 * 3_600_000;
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Every run of whitespace (cards split words over lines and boxes) as one space. */
const flatten = (text: string) => text.replace(/[\s\u200b\u200c\u200d]+/g, " ").trim();

/** "1,149.82" → 114982 satang, without floating point. */
function satang(text: string | undefined): number | null {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})$/.exec(text ?? "");
  return m ? Number(m[1].replace(/,/g, "")) * 100 + Number(m[2]) : null;
}

/** A Bangkok date and time as epoch ms; a Buddhist-era year (two or four digits) is turned into the common era. */
function bangkok(day: number, month: number, year: number, hour: number, minute: number): number | null {
  let y = year < 100 ? year + 2500 : year;
  if (y > 2400) y -= 543;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || y < 2000 || y > 2200) return null;
  const ms = Date.UTC(y, month - 1, day, hour, minute) - BKK_MS;
  return new Date(ms + BKK_MS).getUTCDate() === day ? ms : null;
}

const MASKED = String.raw`[xX*][-xX*\d]*\d{3,4}(?:-[xX*])?`;
const MONEY = String.raw`(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})`;

function direction(flat: string): "in" | "out" | null {
  if (/รายการเงินออก|เงินออก|โอนเงินออก/.test(flat)) return "out";
  if (/รายการเงินเข้า|เงินเข้า/.test(flat)) return "in";
  return null;
}

/** SCB Connect: "+20.00 บาท", "จากบัญชี <name> X-5876 <bank>", "เข้าบัญชี X-9909", "วันที่/เวลา 01/12/2026 13:42", "ยอดเงินที่ใช้ได้". */
function parseScb(flat: string): ParsedNotice {
  const amount = satang(new RegExp(String.raw`\+\s*${MONEY}\s*บาท`).exec(flat)?.[1]);
  const to = new RegExp(String.raw`เข้าบัญชี\s*(${MASKED})`).exec(flat)?.[1];
  if (amount === null || !to) return { kind: "unreadable" };
  const when = /วันที่\s*\/\s*เวลา\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(flat);
  const balance = satang(new RegExp(String.raw`ยอดเงินที่ใช้ได้\s*${MONEY}\s*บาท`).exec(flat)?.[1]);
  let from: IncomingNotice["from"] = null;
  const sender = /จากบัญชี\s*(.+?)\s*เข้าบัญชี/.exec(flat)?.[1]?.trim();
  if (sender) {
    const acct = new RegExp(String.raw`^(.*?)\s*(${MASKED})\s*(.*)$`).exec(sender);
    from = acct ? { name: acct[1].trim(), account: acct[2], bank: acct[3].trim() } : { name: sender, account: "", bank: "" };
  }
  return {
    kind: "incoming",
    amount,
    accountHint: to,
    at: when ? bangkok(Number(when[1]), Number(when[2]), Number(when[3]), Number(when[4]), Number(when[5])) : null,
    balance,
    from,
  };
}

/** K PLUS: "12 ธ.ค. 69 11:03 น.", "เข้าบัญชี xxx-x-x4587-x", "จำนวนเงิน 10.00 บาท", "ยอดเงินคงเหลือ". No sender. */
function parseKbank(flat: string): ParsedNotice {
  const amount = satang(new RegExp(String.raw`จำนวนเงิน\s*${MONEY}\s*บาท`).exec(flat)?.[1]);
  const to = /เข้าบัญชี\s*([xX*\d][-xX*\d]{5,})/.exec(flat)?.[1];
  if (amount === null || !to || !/\d{4}/.test(to)) return { kind: "unreadable" };
  const months = MONTHS.map((m) => m.replace(/\./g, "\\.")).join("|");
  const when = new RegExp(String.raw`(\d{1,2})\s*(${months})\s*(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})`).exec(flat);
  const balance = satang(new RegExp(String.raw`ยอดเงินคงเหลือ\s*${MONEY}\s*บาท`).exec(flat)?.[1]);
  return {
    kind: "incoming",
    amount,
    accountHint: to,
    at: when ? bangkok(Number(when[1]), MONTHS.indexOf(when[2]) + 1, Number(when[3]), Number(when[4]), Number(when[5])) : null,
    balance,
    from: null,
  };
}

/** One notification as the bank's LINE account wrote it (cards already turned into text). */
export function parseNotice(source: NoticeSource, text: string): ParsedNotice {
  const flat = flatten(text);
  const dir = direction(flat);
  if (dir === "out") return { kind: "outgoing" };
  if (dir === null) return { kind: "other" };
  return source === "scb" ? parseScb(flat) : parseKbank(flat);
}

const maskOf = (hint: string) =>
  hint
    .replace(/[^0-9xX*]/g, "")
    .toLowerCase()
    .replace(/\*/g, "x");

/**
 * Whether our account number fits the bank's masked one. Same length: digit by digit, x for hidden
 * (KBank xxx-x-x4587-x). Shorter: the visible digits are the end of the number (SCB X-9909).
 * At least four digits must be visible.
 */
export function accountMatches(accountNo: string, hint: string): boolean {
  const digits = accountNo.replace(/\D/g, "");
  const mask = maskOf(hint);
  if (!digits || (mask.match(/\d/g)?.length ?? 0) < 4) return false;
  if (mask.length === digits.length) return [...mask].every((ch, i) => ch === "x" || ch === digits[i]);
  const tail = mask.replace(/^x+/, "");
  return !tail.includes("x") && digits.endsWith(tail);
}

/**
 * The same bank transaction, whichever LINE message carried it: our account as masked, the amount, the
 * balance after it and the bank's minute. Without balance or time there is none (the message id still
 * keeps one message from being read twice).
 */
export function noticeFingerprint(source: NoticeSource, n: IncomingNotice): string | null {
  if (n.balance === null || n.at === null) return null;
  return `${source}:${maskOf(n.accountHint)}:${n.amount}:${n.balance}:${Math.floor(n.at / 60_000)}`;
}

/** Thai (and English) bank names as SCB writes them → our bank codes. */
const BANK_NAMES: [RegExp, string][] = [
  [/กสิกร|kbank|kasikorn/i, "kbank"],
  [/ไทยพาณิชย์|^scb$|siam commercial/i, "scb"],
  [/กรุงเทพ|^bbl$|bangkok bank/i, "bbl"],
  [/กรุงไทย|^ktb$|krungthai/i, "ktb"],
  [/กรุงศรี|^bay$|krungsri/i, "bay"],
  [/ทหารไทย|ธนชาต|ทีทีบี|^ttb$/i, "ttb"],
  [/ออมสิน|^gsb$/i, "gsb"],
  [/ธ\.?ก\.?ส|เพื่อการเกษตร|^baac$/i, "baac"],
  [/เกียรตินาคิน|^kkp$/i, "kkp"],
  [/ซีไอเอ็มบี|^cimb/i, "cimb"],
  [/ยูโอบี|^uob$/i, "uob"],
  [/แลนด์ แอนด์ เฮ้าส์|แลนด์แอนด์เฮ้าส์|^lhb$/i, "lhb"],
  [/อาคารสงเคราะห์|ธอส|^ghb$/i, "ghb"],
  [/ไอซีบีซี|^icbc/i, "icbc"],
  [/ทิสโก้|^tisco$/i, "tisco"],
  [/อิสลาม|^ibank$/i, "ibank"],
  [/ไทยเครดิต|^tcrb$/i, "tcrb"],
  [/ซิตี้แบงก์|^citi/i, "citi"],
  [/เอชเอสบีซี|^hsbc$/i, "hsbc"],
];

export function senderBankCode(name: string): string | null {
  const s = name.replace(/^ธนาคาร\s*/, "").trim();
  return s ? (BANK_NAMES.find(([re]) => re.test(s))?.[1] ?? null) : null;
}

/**
 * Whether the bank's sender is the member's linked account (same bank, same last four digits).
 * null when the notice names no sender (KBank): there is nothing to compare.
 */
export function senderMatches(from: IncomingNotice["from"], member: { bankCode: string | null; bankAccount: string | null }): boolean | null {
  if (!from) return null;
  const sent = from.account.replace(/\D/g, "");
  const mine = (member.bankAccount ?? "").replace(/\D/g, "");
  if (sent.length < 4 || mine.length < 4 || !member.bankCode) return false;
  return mine.endsWith(sent.slice(-4)) && senderBankCode(from.bank) === member.bankCode;
}

export type ReviewReason =
  | "unreadable"
  | "unknown_account"
  | "ambiguous_account"
  | "no_deposit"
  | "round_amount"
  | "amount_mismatch"
  | "double_payment"
  | "late_payment"
  | "before_deposit"
  | "ambiguous"
  | "sender_mismatch";

/** A deposit of the notice's account, near its amount and time. */
export type DepositCandidate = {
  id: number;
  /** satang the member was asked to transfer */
  amount: number;
  status: string;
  createdAt: number;
  expiresAt: number;
  /** still holds its amount on the account (unique among held amounts) */
  slot: boolean;
  /** the notice already linked to it */
  noticeId: number | null;
};

export type MatchDecision =
  | { action: "credit"; depositId: number; late: boolean }
  /** staff already credited it (from the slip): link the notice, credit nothing */
  | { action: "link"; depositId: number }
  | { action: "review"; reason: ReviewReason; depositId: number | null };

export const MATCH = {
  /** our clock against LINE's */
  skewMs: 60_000,
  /** a notification may come a little after the deposit's deadline */
  graceMs: 5 * 60_000,
  /** a payment this long after the deadline still pays an expired deposit that kept its amount */
  lateMs: 30 * 60_000,
  /** a closed deposit this recent is offered to staff as the likely one */
  suggestMs: 24 * 60 * 60_000,
  /** amounts this close are offered to staff as the likely deposit */
  nearSatang: 10_00,
} as const;

const OPEN = new Set(["awaiting", "pending"]);

/** What to do with one incoming notice, given the deposits of its account near its amount and time. */
export function decideMatch(notice: { amount: number; at: number }, deposits: DepositCandidate[], m = MATCH): MatchDecision {
  const t = notice.at;
  const exact = deposits.filter((d) => d.amount === notice.amount);
  const after = (d: DepositCandidate) => d.createdAt - m.skewMs <= t;
  const review = (reason: ReviewReason, d?: DepositCandidate | null): MatchDecision => ({ action: "review", reason, depositId: d?.id ?? null });

  const open = exact.filter((d) => OPEN.has(d.status) && after(d) && t <= d.expiresAt + m.graceMs);
  if (open.length === 1) return { action: "credit", depositId: open[0].id, late: false };
  if (open.length > 1) return review("ambiguous", open[0]);

  const credited = exact.filter((d) => d.status === "approved" && after(d) && t <= d.expiresAt + m.lateMs);
  const unlinked = credited.filter((d) => d.noticeId === null);
  if (unlinked.length === 1) return { action: "link", depositId: unlinked[0].id };
  if (unlinked.length > 1) return review("ambiguous", unlinked[0]);

  const late = exact.filter((d) => d.status === "expired" && d.slot && after(d) && t <= d.expiresAt + m.lateMs);
  if (late.length === 1) {
    // Nobody else may have been asked for this amount between that deposit and the money.
    const others = exact.some((d) => d.id !== late[0].id && d.createdAt > late[0].createdAt && d.createdAt - m.skewMs <= t);
    return others ? review("ambiguous", late[0]) : { action: "credit", depositId: late[0].id, late: true };
  }
  if (late.length > 1) return review("ambiguous", late[0]);

  const paid = exact.find((d) => d.status === "approved" && d.noticeId !== null && after(d) && t <= d.expiresAt + m.suggestMs);
  if (paid) return review("double_payment", paid);
  const closed = exact.find((d) => (d.status === "expired" || d.status === "rejected") && after(d) && t <= d.expiresAt + m.suggestMs);
  if (closed) return review("late_payment", closed);
  const early = exact.find((d) => OPEN.has(d.status) && !after(d));
  if (early) return review("before_deposit", early);

  const waiting = deposits.filter((d) => OPEN.has(d.status) && after(d) && t <= d.expiresAt + m.graceMs);
  if (notice.amount % 100 === 0) {
    const round = waiting.find((d) => d.amount - (d.amount % 100) === notice.amount);
    if (round) return review("round_amount", round);
  }
  const nearest = waiting
    .filter((d) => Math.abs(d.amount - notice.amount) <= m.nearSatang)
    .sort((a, b) => Math.abs(a.amount - notice.amount) - Math.abs(b.amount - notice.amount))[0];
  return nearest ? review("amount_mismatch", nearest) : review("no_deposit");
}

/**
 * Whether a bank account may be bound to a LINE contact for its notifications: only a deposit account, read
 * in its own bank's format (SCB Connect for SCB, K PLUS for KBank), with a real LINE contact. Both empty: unbound.
 */
export function bindingProblem(kind: string, bankCode: string, b: { source: string | null; mid: string | null }): "source" | "mid" | null {
  if (b.source === null && b.mid === null) return null;
  if (!isNoticeSource(b.source) || kind !== "deposit" || b.source !== bankCode) return "source";
  if (typeof b.mid !== "string" || !/^u[0-9a-f]{32}$/.test(b.mid)) return "mid";
  return null;
}
