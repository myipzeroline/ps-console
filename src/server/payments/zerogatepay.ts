import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Callback, CheckResult, CreateOutcome, GatewayCreds, Payin, PayinState, Payout, PayoutOutcome, PayoutState, Provider } from "./providers";
import { isSandboxKey } from "./rules";

/**
 * ZeroGatePay (https://docs.zerogatepay.com/). One host for live and sandbox: a `sandbox_` key routes
 * every call into the sandbox. Requests and callbacks are signed alike: lowercase hex
 * HMAC-SHA256(secret, METHOD \n PATH \n unix-seconds \n canonical JSON body).
 *
 * Shared verbatim between the back office and the member site (src/server/payments/): change both together.
 */

const API = "https://api.zerogatepay.com";
const USER_AGENT = "pussymobi/1.0";
const TIMEOUT_MS = 15_000;
/** callbacks older or newer than this are refused (the gateway re-signs every retry) */
const CALLBACK_SKEW_S = 300;

/** RFC 8785 (JCS): keys sorted by UTF-16 code units, no whitespace, ECMAScript number and string forms. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("canonicalJson: number out of range");
    const text = JSON.stringify(value);
    if (text === undefined) throw new TypeError(`canonicalJson: cannot encode ${typeof value}`);
    return text;
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(",")}}`;
}

/** `body` null or undefined signs as an empty string (GET, or a POST without a body). */
export function zgpSign(secret: string, method: string, path: string, ts: number | string, body: unknown): string {
  const canonical = body === undefined || body === null ? "" : canonicalJson(body);
  return createHmac("sha256", secret).update([method.toUpperCase(), path, String(ts), canonical].join("\n")).digest("hex");
}

/** A callback is genuine when it was signed for our callback path with our secret in the last 5 minutes. */
export function zgpVerify(secret: string, path: string, h: { timestamp: string | null; signature: string | null }, body: unknown, nowMs = Date.now()): boolean {
  const ts = h.timestamp?.trim() ?? "";
  if (!/^\d{1,12}$/.test(ts) || Math.abs(nowMs / 1000 - Number(ts)) > CALLBACK_SKEW_S) return false;
  const got = h.signature?.trim().toLowerCase() ?? "";
  if (!/^[0-9a-f]{64}$/.test(got)) return false;
  let want: string;
  try {
    want = zgpSign(secret, "POST", path, ts, body);
  } catch {
    return false;
  }
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(want, "hex"));
}

/** ZeroGatePay's payin statuses (§6.2): pending/processing are open; rejected is on its way to refunded. */
export function payinStateOf(status: string): PayinState {
  switch (status) {
    case "success":
      return "paid";
    case "failed":
      return "failed";
    case "expired":
      return "expired";
    case "cancelled":
      return "cancelled";
    case "rejected":
    case "refunded":
      return "reversed";
    default:
      return "open";
  }
}

/**
 * ZeroGatePay's payout statuses (§9.1). success can still be reverted (→ rejected → refunded); failed can be
 * pushed through their review; expired can still turn into success: only refunded and partial_success are final.
 */
export function payoutStateOf(status: string): PayoutState {
  switch (status) {
    case "success":
      return "paid";
    case "partial_success":
      return "partial";
    case "failed":
      return "failed";
    case "rejected":
    case "refunded":
      return "reversed";
    case "expired":
      return "late";
    default:
      return "open";
  }
}

const money = (v: unknown) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) : null);

function toPayout(raw: unknown): Payout | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.status !== "string") return null;
  return {
    txnId: r.id,
    ref: typeof r.merchant_ref_id === "string" ? r.merchant_ref_id : "",
    status: r.status,
    state: payoutStateOf(r.status),
    amount: money(r.request_amount) ?? -1,
    // GET reports only the first Smart Withdraw leg in transfer_amount; chain_transfer_amount covers them all (§9.2).
    paid: money(r.chain_transfer_amount) ?? money(r.transfer_amount),
    fee: money(r.fee_amount),
    currency: typeof r.currency_code === "string" ? r.currency_code : "",
    sandbox: r.environment === "sandbox",
  };
}

/** Payout refusals that arrive as 5xx but create nothing (§11.4). */
const FINAL_PAYOUT_REFUSALS = new Set(["ORGANIZATION_CAPACITY_EXCEEDED", "PAYOUT_UNDER_MAINTENANCE", "PROVIDER_CAPACITY_EXCEEDED"]);

/** Create refusals that arrive as 5xx but leave nothing open to look up (§11.2). */
const FINAL_REFUSALS = new Set(["PROVIDER_CAPACITY_EXCEEDED", "ACCOUNT_PREPARING", "PAYIN_UNDER_MAINTENANCE", "ORGANIZATION_CAPACITY_EXCEEDED", "PLATFORM_CREDIT_EXHAUSTED"]);

/** Site bank codes (src/domain/banks.ts) → ZeroGatePay platform codes. */
const PLATFORMS: Record<string, string> = {
  kbank: "KBANK",
  scb: "SCB",
  bbl: "BBL",
  ktb: "KTB",
  bay: "BAY",
  ttb: "TTB",
  gsb: "GSB",
  baac: "BAAC",
  kkp: "KK",
  cimb: "CIMB",
  uob: "UOB",
  lhb: "LHB",
  ghb: "GHB",
  icbc: "ICBC",
  tisco: "TISCO",
  ibank: "IBANK",
};

function toPayin(raw: unknown): Payin | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.status !== "string") return null;
  const amount = Number(r.request_amount);
  const expires = Number(r.expired_at);
  return {
    txnId: r.id,
    ref: typeof r.merchant_ref_id === "string" ? r.merchant_ref_id : "",
    status: r.status,
    state: payinStateOf(r.status),
    amount: r.request_amount != null && Number.isFinite(amount) ? Math.round(amount * 100) : -1,
    currency: typeof r.currency_code === "string" ? r.currency_code : "",
    payUrl: typeof r.paypage_url === "string" && r.paypage_url.startsWith("https://") ? r.paypage_url : null,
    expiresAt: Number.isFinite(expires) && expires > 0 ? expires * 1000 : null,
    sandbox: r.environment === "sandbox",
  };
}

type Envelope = { success?: boolean; code?: unknown; message?: unknown; data?: unknown; active_payin?: unknown };
type Reply = { ok: true; data: unknown } | { ok: false; http: number; code: string; message: string; body: Envelope | null; transient: boolean };

async function call(c: GatewayCreds, method: "GET" | "POST", path: string, opts: { body?: Record<string, unknown>; query?: Record<string, string> } = {}): Promise<Reply> {
  const ts = Math.floor(Date.now() / 1000);
  const headers: Record<string, string> = {
    "X-API-Key": c.apiKey,
    "X-Timestamp": String(ts),
    // the query string is not signed
    "X-Signature": zgpSign(c.secret, method, path, ts, opts.body ?? null),
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
  if (opts.body) headers["Content-Type"] = "application/json";
  const query = opts.query ? `?${new URLSearchParams(opts.query)}` : "";
  let res: Response;
  try {
    res = await fetch(`${API}${path}${query}`, {
      method,
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, http: 0, code: timedOut ? "TIMEOUT" : "NETWORK", message: error instanceof Error ? error.message.slice(0, 200) : "network error", body: null, transient: true };
  }
  let env: Envelope | null = null;
  try {
    env = (await res.json()) as Envelope;
  } catch {
    env = null;
  }
  if (res.ok && env && env.success !== false) return { ok: true, data: env.data };
  return {
    ok: false,
    http: res.status,
    code: typeof env?.code === "string" && env.code ? env.code : `HTTP_${res.status}`,
    message: typeof env?.message === "string" ? env.message.slice(0, 200) : res.statusText,
    body: env,
    transient: res.status === 429 || res.status >= 500,
  };
}

/** Rows of a list answer, whether the API sends them bare or wrapped. */
function rows(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const key of ["items", "data", "rows"]) {
      const inner = (data as Record<string, unknown>)[key];
      if (Array.isArray(inner)) return inner;
    }
    return [data];
  }
  return [];
}

export const zerogatepay: Provider = {
  label: "ZeroGatePay",
  logo: "zerogatepay.webp",

  isSandboxKey: (apiKey) => isSandboxKey("zerogatepay", apiKey),

  // Whole baht divisible by 100, or exactly 50 (deposits only).
  amountOk: (amount) => Number.isInteger(amount) && amount > 0 && (amount % 100_00 === 0 || amount === 50_00),

  // ZeroGatePay's service notice: deposits 50 to 45,000 baht (an organization's own range can differ: see check()).
  limits: { min: 50_00, max: 45_000_00 },

  platformOf: (bankCode) => PLATFORMS[bankCode] ?? null,

  async createPayin(c, r): Promise<CreateOutcome> {
    const platform = PLATFORMS[r.payer.bankCode];
    if (!platform) return { ok: false, reason: "rejected", code: "BANK_NOT_SUPPORTED", message: `no platform for ${r.payer.bankCode}` };
    const body: Record<string, unknown> = {
      merchant_ref_id: r.ref,
      account_identifier: r.payer.account,
      account_holder_name: r.payer.name,
      account_platform: platform,
      customer_key: r.customerKey,
      currency_code: "THB",
      request_amount: r.amount / 100,
    };
    if (r.returnUrl) body.redirect_url = r.returnUrl;
    const res = await call(c, "POST", "/v3/payins", { body });
    if (res.ok) {
      const payin = toPayin(res.data);
      return payin ? { ok: true, payin } : { ok: false, reason: "unknown", code: "BAD_REPLY", message: "unreadable answer" };
    }
    if (res.code === "PAYIN_ACTIVE_EXISTS") {
      const payin = toPayin(res.body?.active_payin);
      if (payin) return { ok: false, reason: "active", payin };
    }
    // Duplicate reference: an earlier attempt got through. In progress: another create is mid-flight.
    // Some 503s are final all the same: the payin was stored as failed (reference used up) or nothing was stored.
    const unknown = (res.transient && !FINAL_REFUSALS.has(res.code)) || res.code === "PAYIN_CREATE_IN_PROGRESS" || res.code === "REFERENCE_ID_DUPLICATE";
    return { ok: false, reason: unknown ? "unknown" : "rejected", code: res.code, message: res.message };
  },

  async getPayin(c, by) {
    if (by.txnId) {
      const res = await call(c, "GET", `/v1/payins/${encodeURIComponent(by.txnId)}`);
      if (res.ok) {
        const payin = toPayin(res.data);
        return payin ? { ok: true, payin } : { ok: false, code: "BAD_REPLY", message: "unreadable answer" };
      }
      if (res.http === 404) return { ok: true, payin: null };
      return { ok: false, code: res.code, message: res.message };
    }
    const res = await call(c, "GET", "/v1/payins", { query: { merchant_ref_id: by.ref } });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    const payin = rows(res.data)
      .map(toPayin)
      .find((p) => p?.ref === by.ref);
    return { ok: true, payin: payin ?? null };
  },

  async cancelPayin(c, txnId) {
    const res = await call(c, "POST", `/v2/payins/${encodeURIComponent(txnId)}/cancel`);
    if (res.ok) return { ok: true };
    // Already final, or a slip was uploaded (these can also come back as 500 in a race).
    const final = res.code === "PAYIN_NOT_CANCELLABLE" || res.code === "PAYIN_HAS_SLIP";
    return { ok: false, final, code: res.code, message: res.message };
  },

  verifyCallback: (c, path, headers, body, now) =>
    zgpVerify(c.secret, path, { timestamp: headers.get("x-timestamp"), signature: headers.get("x-signature") }, body, now),

  readCallback(body, headers): Callback | null {
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    const b = body as Record<string, unknown>;
    if (typeof b.id !== "string" || !b.id || b.id.length > 64) return null;
    if (typeof b.status !== "string" || !b.status || b.status.length > 30) return null;
    const kind = headers.get("x-transaction-type") ?? (typeof b.transaction_type === "string" ? b.transaction_type : null);
    return {
      txnId: b.id,
      status: b.status,
      ref: typeof b.merchant_ref_id === "string" ? b.merchant_ref_id.slice(0, 80) : null,
      kind,
      sandbox: headers.get("x-environment") === "sandbox" || b.environment === "sandbox",
    };
  },

  // Whole hundreds of baht (no 50 exception for payouts); ZeroGatePay's service notice: 100 to 45,000 baht.
  payoutAmountOk: (amount) => Number.isInteger(amount) && amount > 0 && amount % 100_00 === 0,
  payoutLimits: { min: 100_00, max: 45_000_00 },

  async createPayout(c, r): Promise<PayoutOutcome> {
    const platform = PLATFORMS[r.payee.bankCode];
    if (!platform) return { ok: false, reason: "rejected", code: "BANK_NOT_SUPPORTED", message: `no platform for ${r.payee.bankCode}` };
    const res = await call(c, "POST", "/v3/payouts", {
      body: {
        merchant_ref_id: r.ref,
        account_identifier: r.payee.account,
        account_holder_name: r.payee.name,
        account_platform: platform,
        currency_code: "THB",
        request_amount: r.amount / 100,
        sender_type: "BANK_TRANSFER",
        customer_key: r.customerKey,
      },
    });
    if (res.ok) {
      const payout = toPayout(res.data);
      return payout ? { ok: true, payout } : { ok: false, reason: "unknown", code: "BAD_REPLY", message: "unreadable answer" };
    }
    // A used reference answers PAYOUT_REQUEST_<status> (or REFERENCE_ID_DUPLICATE): the first attempt got through.
    const duplicate = res.code.startsWith("PAYOUT_REQUEST_") || res.code === "REFERENCE_ID_DUPLICATE";
    const unknown = duplicate || (res.transient && !FINAL_PAYOUT_REFUSALS.has(res.code));
    return { ok: false, reason: unknown ? "unknown" : "rejected", code: res.code, message: res.message };
  },

  async getPayout(c, by) {
    if (by.txnId) {
      const res = await call(c, "GET", `/v1/payouts/${encodeURIComponent(by.txnId)}`);
      if (res.ok) {
        const payout = toPayout(res.data);
        return payout ? { ok: true, payout } : { ok: false, code: "BAD_REPLY", message: "unreadable answer" };
      }
      if (res.http === 404) return { ok: true, payout: null };
      return { ok: false, code: res.code, message: res.message };
    }
    const res = await call(c, "GET", "/v1/payouts", { query: { merchant_ref_id: by.ref } });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    const payout = rows(res.data)
      .map(toPayout)
      .find((p) => p?.ref === by.ref);
    return { ok: true, payout: payout ?? null };
  },

  async check(c): Promise<CheckResult> {
    const me = await call(c, "GET", "/v1/me");
    if (!me.ok) return { ok: false, code: me.code, message: me.message };
    const org = (me.data ?? {}) as Record<string, unknown>;
    const name = typeof org.name === "string" ? org.name : "";
    const code = typeof org.code === "string" ? org.code : "";
    const limits = await call(c, "GET", "/v1/me/limits", { query: { currency_code: "THB" } });
    let min: number | null = null;
    let max: number | null = null;
    if (limits.ok) {
      for (const row of rows(limits.data)) {
        const r = (row ?? {}) as Record<string, unknown>;
        if (r.currency_code !== undefined && r.currency_code !== "THB") continue;
        const lo = Number(r.min_deposit);
        const hi = Number(r.max_deposit);
        if (Number.isFinite(lo) && lo > 0) min = min === null ? lo * 100 : Math.min(min, lo * 100);
        if (Number.isFinite(hi) && hi > 0) max = max === null ? hi * 100 : Math.max(max, hi * 100);
      }
    }
    return { ok: true, org: name && code && name !== code ? `${name} (${code})` : name || code, min, max };
  },
};
