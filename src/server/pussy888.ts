import "server-only";
import { compactUuid, uuidv7 } from "@/domain/uuid";
import { createHash } from "node:crypto";

/**
 * pussy888 agent API (document "pussy888接口API说明文档"). Every call is a form POST signed with
 * sign = UPPER(md5(lower(authcode + key + time + secretKey))), where key is the userName of the call
 * (the order id for getOrder) and time is epoch ms. Accounts and credit live on apiURL, reports and
 * order lookups on api2URL.
 *
 * Money: the game counts credits (two decimals), and one credit is worth PUSSY888_BAHT_PER_CREDIT baht
 * of website money (10 here: a ฿100 deposit is 10 credits in the game). Everything this module returns
 * or takes is website money in satang, converted at that rate; `credits` fields carry the game's own
 * number (in hundredths) for showing what the member sees in the app. The smallest amount that can
 * move is one hundredth of a credit, `gameStep()` satang (10 satang at 10 baht a credit).
 *
 * The same file is used by the member site (../pussymobi/src/server/pussy888.ts): keep it free of
 * imports from either app.
 */

export interface Pussy888Config {
  apiUrl: string;
  api2Url: string;
  /** the agent new players are created under, and whose reports are read */
  agent: string;
  /** recorded by pussy888 as who moved the credit */
  actionUser: string;
  authcode: string;
  secretKey: string;
  /** baht of website money per game credit; a whole number so amounts stay whole satang */
  bahtPerCredit: number;
}

const withSlash = (url: string) => (url.endsWith("/") ? url : `${url}/`);

/** The connection from the environment, or null while it is not configured. */
export function pussy888Config(env: Record<string, string | undefined> = process.env): Pussy888Config | null {
  const agent = env.PUSSY888_AGENT?.trim();
  const authcode = env.PUSSY888_AUTHCODE?.trim();
  const secretKey = env.PUSSY888_SECRET_KEY?.trim();
  if (!agent || !authcode || !secretKey) return null;
  const rate = Number(env.PUSSY888_BAHT_PER_CREDIT?.trim() || "10");
  // A wrong rate would move ten times too much or too little: refuse to run rather than guess.
  if (!Number.isInteger(rate) || rate < 1 || rate > 1000) return null;
  return {
    apiUrl: withSlash(env.PUSSY888_API_URL?.trim() || "http://api.pussy888.com/"),
    api2Url: withSlash(env.PUSSY888_API2_URL?.trim() || "http://api2.pussy888.com/"),
    agent,
    actionUser: env.PUSSY888_ACTION_USER?.trim() || agent,
    authcode,
    secretKey,
    bahtPerCredit: rate,
  };
}

export const pussy888Ready = () => pussy888Config() !== null;

/** What must never show on a staff screen: the agent's account names and the API credentials. */
export function pussy888Hidden(): string[] {
  const cfg = pussy888Config();
  return cfg ? [cfg.agent, cfg.actionUser, cfg.authcode, cfg.secretKey] : [];
}

/** Baht of website money per game credit (10: ฿100 = 10 credits). */
export const bahtPerCredit = () => pussy888Config()?.bahtPerCredit ?? 10;

/** Satang in one hundredth of a credit: the smallest amount of website money that can go in or out. */
export const gameStep = () => bahtPerCredit();

/** The largest part of `satang` that can move into the game (a whole number of credit hundredths). */
export const movable = (satang: number) => satang - (satang % gameStep());

export function signOf(authcode: string, key: string, time: number, secretKey: string): string {
  return createHash("md5").update(`${authcode}${key}${time}${secretKey}`.toLowerCase()).digest("hex").toUpperCase();
}

export type FailureKind = "config" | "timeout" | "network" | "http" | "parse" | "api";

/**
 * A call that did not succeed. `kind` says how far it got: "timeout" and "network" (and "http" 5xx)
 * may have reached pussy888, so anything that moves credit must be checked with getOrder before it is
 * called failed; "api" is pussy888 answering with an error code.
 */
export class Pussy888Error extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly code: number | null,
    message: string,
  ) {
    super(message);
    this.name = "Pussy888Error";
  }
}

type Params = Record<string, string | number>;
type Answer = Record<string, unknown>;

/** Tests swap the transport; production always uses fetch. */
let transport: (url: string, body: URLSearchParams, timeoutMs: number) => Promise<{ status: number; text: string }> = async (url, body, timeoutMs) => {
  const res = await fetch(url, {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  return { status: res.status, text: await res.text() };
};

export function setPussy888Transport(next: typeof transport) {
  const before = transport;
  transport = next;
  return () => {
    transport = before;
  };
}

async function call(host: "api" | "api2", path: string, params: Params, key: string, timeoutMs = 15_000): Promise<Answer> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured (PUSSY888_AGENT, PUSSY888_AUTHCODE, PUSSY888_SECRET_KEY)");
  const time = Date.now();
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) body.set(k, String(v));
  body.set("authcode", cfg.authcode);
  body.set("time", String(time));
  body.set("sign", signOf(cfg.authcode, key, time, cfg.secretKey));
  const url = (host === "api" ? cfg.apiUrl : cfg.api2Url) + path;
  let res: { status: number; text: string };
  try {
    res = await transport(url, body, timeoutMs);
  } catch (error) {
    const name = (error as { name?: string }).name;
    throw new Pussy888Error(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null, error instanceof Error ? error.message : String(error));
  }
  if (res.status < 200 || res.status >= 300) throw new Pussy888Error("http", res.status, `HTTP ${res.status}`);
  let data: unknown;
  try {
    data = JSON.parse(res.text.trim());
  } catch {
    throw new Pussy888Error("parse", null, `not JSON: ${res.text.slice(0, 120)}`);
  }
  if (!data || typeof data !== "object") throw new Pussy888Error("parse", null, "empty answer");
  return data as Answer;
}

const ok = (a: Answer) => a.success === true || a.success === "true";
const codeOf = (a: Answer): number | null => {
  const n = Number(a.code);
  return Number.isFinite(n) ? n : null;
};
const text = (v: unknown) => (typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : String(v));

/** "4930.12" → 493012: a two-decimal amount as a whole number of hundredths. Unknown → null. */
export function hundredths(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(text(v).replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** A game amount (credits, as pussy888 sends it) in satang of website money. */
export const creditsToSatang = (v: unknown, rate = bahtPerCredit()): number | null => {
  const h = hundredths(v);
  return h === null ? null : h * rate;
};

/** Satang of website money as the credits pussy888 expects ("10.00" for ฿100 at 10 baht a credit). */
export function satangToCredits(satang: number, rate = bahtPerCredit()): string {
  if (!Number.isInteger(satang) || satang % rate !== 0) throw new RangeError(`${satang} satang is not a whole number of credit hundredths (${rate} satang each)`);
  return (satang / rate / 100).toFixed(2);
}

function failIfNot(a: Answer, what: string): Answer {
  if (ok(a)) return a;
  throw new Pussy888Error("api", codeOf(a), text(a.msg) || `${what} failed`);
}

/* ---------- accounts ---------- */

export interface GameUser {
  username: string;
  /** what the member's credit is worth in website money, satang */
  balance: number;
  /** the credit as the app shows it, in hundredths (1000 = 10.00 credits) */
  credits: number;
  /** the agent the player sits under */
  agent: string;
  /** pussy888 Status: 1 active */
  active: boolean;
  /** in a game right now (GameID / TableID set): credit cannot be taken out */
  inGame: boolean;
  name: string;
  tel: string;
}

const toUser = (a: Answer): GameUser => ({
  username: text(a.Account),
  balance: creditsToSatang(a.MoneyNum ?? a.ScoreNum) ?? 0,
  credits: hundredths(a.MoneyNum ?? a.ScoreNum) ?? 0,
  agent: text(a.Agent),
  active: Number(a.Status) === 1,
  inGame: Number(a.GameID ?? -1) > 0 || Number(a.TableID ?? -1) > 0,
  name: text(a.Name),
  tel: text(a.Tel),
});

/** A player's balance and state; null when pussy888 has no such account. */
export async function getUser(username: string): Promise<GameUser | null> {
  const a = await call("api", "ashx/account/account.ashx", { action: "getUserInfo", userName: username }, username);
  // {"code":-1,"msg":"no this account ..","success":false}
  if (!ok(a)) {
    if (codeOf(a) === -1 && /no this account/i.test(text(a.msg))) return null;
    throw new Pussy888Error("api", codeOf(a), text(a.msg) || "getUserInfo failed");
  }
  return text(a.Account) ? toUser(a) : null;
}

/** The agent's own credit (what players' credit is moved from). */
export async function getAgent(): Promise<GameUser> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured");
  const user = await getUser(cfg.agent);
  if (!user) throw new Pussy888Error("api", null, `agent ${cfg.agent} not found`);
  return user;
}

/** A free player name the pussy888 system makes up (e.g. th005037667); not reserved until addUser. */
export async function randomUserName(): Promise<string> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured");
  const a = failIfNot(await call("api", "ashx/account/account.ashx", { action: "RandomUserName", userName: cfg.agent }, cfg.agent), "RandomUserName");
  const name = text(a.account ?? a.Account);
  if (!/^[A-Za-z0-9_]{3,40}$/.test(name)) throw new Pussy888Error("parse", null, `unexpected username "${name}"`);
  return name;
}

/** Name and Tel are stored by pussy888 in a charset without Thai: send ASCII only. */
const ascii = (s: string, max: number) =>
  s
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, max);

export interface NewPlayer {
  username: string;
  password: string;
  name?: string;
  tel?: string;
  memo?: string;
}

/** Create a player under the agent. Throws Pussy888Error (code -1: the name is taken). */
export async function addPlayer(p: NewPlayer): Promise<void> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured");
  const a = await call(
    "api",
    "ashx/account/account.ashx",
    {
      action: "addUser",
      agent: cfg.agent,
      PassWd: p.password,
      pwdtype: 1,
      userName: p.username,
      Name: ascii(p.name ?? "", 40) || p.username,
      Tel: ascii(p.tel ?? "", 20) || "-",
      Memo: ascii(p.memo ?? "", 60) || "-",
      UserType: 1,
    },
    p.username,
  );
  failIfNot(a, "addUser");
}

/** Change a player's password (pussy888 needs the current one). */
export async function changePassword(username: string, oldPassword: string, password: string, info: { name?: string; tel?: string; memo?: string } = {}): Promise<void> {
  const a = await call(
    "api",
    "ashx/account/account.ashx",
    {
      action: "editUser",
      userName: username,
      OldPassWd: oldPassword,
      PassWd: password,
      pwdtype: 1,
      Name: ascii(info.name ?? "", 40) || username,
      Tel: ascii(info.tel ?? "", 20) || "-",
      Memo: ascii(info.memo ?? "", 60) || "-",
    },
    username,
  );
  failIfNot(a, "editUser");
}

/**
 * pussy888's `disable` action switches an account between off and on, so the current state is read
 * first and the switch only pressed when it differs. Returns the state after.
 */
export async function setPlayerEnabled(username: string, enabled: boolean): Promise<boolean> {
  const before = await getUser(username);
  if (!before) throw new Pussy888Error("api", -9, "account not found");
  if (before.active === enabled) return enabled;
  const a = failIfNot(await call("api", "ashx/account/account.ashx", { action: "disable", userName: username }, username), "disable");
  const type = Number(a.type);
  return type === 2 ? true : type === 1 ? false : enabled;
}

/* ---------- credit ---------- */

/**
 * Order ids are unique on pussy888 and at most 50 characters: a UUID version 7 (time first, so they sort
 * by when they were made) in its 32 letters-and-digits form, the characters every order id has used.
 */
export function newOrderId(): string {
  return compactUuid(uuidv7());
}

export type ScoreOutcome =
  /** applied; `balance` is the player's credit after it (satang of website money) when pussy888 said */
  | { status: "done"; balance: number | null; code: number | null; message: string }
  /** refused before anything moved */
  | { status: "failed"; code: number | null; message: string; reason: "inGame" | "insufficient" | "noAccount" | "rejected" }
  /** no clear answer: look the order up before deciding */
  | { status: "unknown"; code: number | null; message: string };

/** setScore codes that mean pussy888 refused the order outright. */
const REFUSED: Record<number, "inGame" | "insufficient" | "noAccount" | "rejected"> = {
  [-2]: "rejected", // signature
  [-5]: "rejected", // amount
  [-7]: "inGame",
  [-8]: "insufficient",
  [-9]: "noAccount",
  [-99]: "rejected",
};

/**
 * Add (amount > 0) or take (amount < 0) credit on a player, `amount` in satang of website money (a
 * multiple of gameStep()). Never throws for an answer pussy888 gave: the outcome says whether it moved,
 * did not, or is unknown (timeout, busy, -1 order already used, …). Only "failed" is safe to undo
 * without asking getOrder.
 */
export async function setScore(username: string, amount: number, orderId: string, actionIp = "127.0.0.1"): Promise<ScoreOutcome> {
  if (!Number.isInteger(amount) || amount === 0) throw new RangeError("amount must be a non-zero whole number of satang");
  const cfg = pussy888Config();
  const scoreNum = satangToCredits(amount, cfg?.bahtPerCredit);
  if (!cfg) return { status: "failed", code: null, message: "pussy888 is not configured", reason: "rejected" };
  let a: Answer;
  try {
    a = await call(
      "api",
      "ashx/account/setScore.ashx",
      { action: "setServerScore", orderid: orderId, scoreNum, userName: username, ActionUser: cfg.actionUser, ActionIp: actionIp || "127.0.0.1" },
      username,
      20_000,
    );
  } catch (error) {
    const e = error as Pussy888Error;
    if (e.kind === "http" && e.code !== null && e.code < 500) return { status: "failed", code: e.code, message: e.message, reason: "rejected" };
    return { status: "unknown", code: e.code ?? null, message: e.message };
  }
  const code = codeOf(a);
  const message = text(a.msg);
  if (ok(a)) return { status: "done", balance: creditsToSatang(a.money, cfg.bahtPerCredit), code, message };
  if (code !== null && code in REFUSED) return { status: "failed", code, message, reason: REFUSED[code] };
  return { status: "unknown", code, message };
}

export interface OrderInfo {
  exists: boolean;
  username: string;
  /** satang of website money, signed as sent */
  amount: number;
  /** the player's credit after the order, in satang of website money */
  after: number | null;
  at: string;
}

/** Look up an order by id: whether pussy888 applied it. */
export async function getOrder(orderId: string): Promise<OrderInfo> {
  const a = await call("api2", "ashx/getOrder.ashx", { orderid: orderId }, orderId);
  const exists = Number(a.code) === 1;
  if (!exists && !ok(a) && text(a.OrderId) !== orderId) throw new Pussy888Error("api", codeOf(a), text(a.msg) || "getOrder failed");
  return { exists, username: text(a.UserName), amount: creditsToSatang(a.ScoreNum) ?? 0, after: creditsToSatang(a.AfterNum), at: text(a.C_DateTime) };
}

/* ---------- reports (api2) ---------- */

/** Bangkok wall-clock "YYYY-MM-DD HH:mm:ss" of an epoch ms. */
export function bkkStamp(ms: number): string {
  return new Date(ms + 7 * 3_600_000).toISOString().replace("T", " ").slice(0, 19);
}

export interface PlayerDay {
  day: string;
  /** bets ("press"), satang of website money */
  bets: number;
  /** what the house won ("win"), satang of website money; negative when the player won */
  houseWin: number;
}

/** A player's bets and the house result per day, between two "YYYY-MM-DD" days (inclusive). */
export async function playerDays(username: string, fromDay: string, toDay: string): Promise<PlayerDay[]> {
  const a = failIfNot(
    await call("api2", "ashx/AccountReport.ashx", { userName: username, sDate: `${fromDay} 00:00:00`, eDate: `${toDay} 23:59:59` }, username),
    "AccountReport",
  );
  const rows = Array.isArray(a.results) ? (a.results as Answer[]) : [];
  return rows.map((r) => ({ day: text(r.mydate).slice(0, 10), bets: creditsToSatang(r.press) ?? 0, houseWin: creditsToSatang(r.win) ?? 0 }));
}

export interface PlayerTotal {
  username: string;
  /** satang the house won from the player over the range; negative when the player won */
  houseWin: number;
}

/** Every player under the agent who played between two days, with the house result. */
export async function playerTotals(fromDay: string, toDay: string): Promise<PlayerTotal[]> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured");
  const a = failIfNot(
    await call("api2", "ashx/AgentTotalReport.ashx", { userName: cfg.agent, sDate: fromDay, eDate: toDay, Type: "ServerTotalReport" }, cfg.agent, 30_000),
    "AgentTotalReport",
  );
  const rows = Array.isArray(a.results) ? (a.results as Answer[]) : [];
  return rows.map((r) => ({ username: text(r.Account), houseWin: creditsToSatang(r.win) ?? 0 })).filter((r) => r.username);
}

/** The agent's result per day (what the house won across all its players). */
export async function agentDays(fromDay: string, toDay: string): Promise<{ day: string; houseWin: number }[]> {
  const cfg = pussy888Config();
  if (!cfg) throw new Pussy888Error("config", null, "pussy888 is not configured");
  const a = failIfNot(await call("api2", "ashx/AgentMoneyLog.ashx", { userName: cfg.agent, sDate: fromDay, eDate: toDay }, cfg.agent, 30_000), "AgentMoneyLog");
  const rows = Array.isArray(a.results) ? (a.results as Answer[]) : [];
  return rows.map((r) => ({ day: text(r.mydate).slice(0, 10), houseWin: creditsToSatang(r.win) ?? 0 }));
}

export interface ScoreLogRow {
  at: string;
  /** satang, signed */
  amount: number;
  before: number | null;
  after: number | null;
  by: string;
  ip: string;
  orderId: string;
}

/** Credit moves on a player (who added or took what), newest first as pussy888 returns them. */
export async function scoreLog(username: string, from: number, to: number, page = 1): Promise<{ rows: ScoreLogRow[]; total: number }> {
  const a = failIfNot(
    await call("api2", "ashx/UserscoreLog.ashx", { userName: username, sDate: bkkStamp(from), eDate: bkkStamp(to), pageIndex: page }, username),
    "UserscoreLog",
  );
  const rows = Array.isArray(a.results) ? (a.results as Answer[]) : [];
  return {
    total: Number(a.total ?? rows.length) || 0,
    rows: rows.map((r) => ({
      at: text(r.CreateTime ?? r.C_DateTime ?? r.createtime ?? r.time),
      amount: creditsToSatang(r.ScoreNum ?? r.scoreNum) ?? 0,
      before: creditsToSatang(r.BeforeNum ?? r.beforeNum),
      after: creditsToSatang(r.AfterNum ?? r.afterNum),
      by: text(r.ActionUser ?? r.Account ?? r.actionUser),
      ip: text(r.ActionIp ?? r.IP ?? r.actionIp),
      orderId: text(r.OrderId ?? r.orderid),
    })),
  };
}

export interface GameLogRow {
  at: string;
  game: string;
  /** satang */
  bet: number;
  /** satang paid back to the player */
  win: number;
  before: number | null;
  after: number | null;
}

/** A player's game rounds between two times (pussy888 may answer "try later" while it builds them). */
export async function gameLog(
  username: string,
  from: number,
  to: number,
  page = 1,
  pageSize = 50,
): Promise<{ rows: GameLogRow[]; total: number; bet: number; win: number; busy: boolean }> {
  const a = await call(
    "api2",
    "ashx/GameLog.ashx",
    { userName: username, sDate: bkkStamp(from), eDate: bkkStamp(to), pageIndex: page, pageSize: Math.min(Math.max(pageSize, 1), 1000) },
    username,
  );
  failIfNot(a, "GameLog");
  const rows = Array.isArray(a.results) ? (a.results as Answer[]) : [];
  return {
    busy: /try later/i.test(text(a.msg)) && rows.length === 0,
    total: Number(a.total ?? rows.length) || 0,
    bet: creditsToSatang(a.bet) ?? 0,
    win: creditsToSatang(a.win) ?? 0,
    rows: rows.map((r) => ({
      at: text(r.CreateTime ?? r.createtime ?? r.time ?? r.EndTime),
      game: text(r.GameName ?? r.gamename ?? r.GameID ?? r.gameid),
      bet: creditsToSatang(r.bet ?? r.Bet ?? r.press) ?? 0,
      win: creditsToSatang(r.Win ?? r.win) ?? 0,
      before: creditsToSatang(r.BeginBlance ?? r.BeginBalance ?? r.beforeScore),
      after: creditsToSatang(r.EndBlance ?? r.EndBalance ?? r.afterScore),
    })),
  };
}
