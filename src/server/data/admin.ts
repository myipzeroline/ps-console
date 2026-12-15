import "server-only";
// Authorization lives here, next to the data: Next renders layouts and pages in parallel,
// so the admin layout gate alone does not stop a page from reading admin data.
import { io } from "next/cache";
import { bankList, maskAccount, maskPhone } from "@/domain/banks";
import { tickerNotes } from "@/domain/ticker";
import { readLoginPopup } from "@/domain/login-popup";
import { PROVIDER_IDS, providerOf } from "@/server/payments/providers";
import { memberSearchWhere, type MemberListView, type MemberSort } from "@/domain/member-list";
import { MEMBER_EDIT_ACTIONS, memberEditOf } from "@/domain/member-edits";
import { addDays, dayKey, dayStartMs } from "@/core/rules/time";
import { json, q, q1, tolerateMissingColumn, tolerateMissingTable } from "@/server/db";
import { can, type Employee } from "@/server/services/employee-auth";
import { listBanners } from "@/server/services/banners";
import { pointsOf } from "@/server/services/points";
import { blockedAmong, blocksFor, listBlocks, othersBlocked, type BlockRow } from "@/server/services/blocklist";
import { isBlockKind, type Identity } from "@/domain/blocklist";
import { getSetting, getSettings } from "@/server/services/settings";
import { listRoles, listStaff, listStaffNames } from "@/server/services/employees";
import { recentStaffSignIns } from "@/server/logs";
import { auditIntegrity } from "@/server/services/audit";
import { bankMoves, listBankAccounts } from "@/server/services/banks";
import { getEmployee, loginUrl, needsTotpSetup, requireEmployee } from "@/server/session";
import { redirect } from "next/navigation";
import { gameSecretReady } from "@/server/game-secret";
import { redact } from "@/domain/redact";
import { getAgent, getUser, pussy888Config, pussy888Hidden, type GameUser } from "@/server/pussy888";
import { lastStatsSync } from "@/server/services/game-stats";
import type { TransferRow } from "@/server/services/game-wallet";
import { memberLevel } from "@/server/services/levels";
import { listLobbyGames } from "@/server/services/lobby";
import { cdnReady } from "@/server/cdn";
import { listContacts } from "@/server/line/records";

/** Whether the SMS provider the member app sends one-time codes with is configured in this environment. */
const smsConfigured = () => {
  const p = process.env.SMS_PROVIDER;
  if (p === "thaibulksms") return !!(process.env.THAIBULKSMS_API_KEY && process.env.THAIBULKSMS_API_SECRET);
  return p === "log" && process.env.NODE_ENV !== "production";
};

/** Phone and bank numbers in full only for staff allowed to contact members or pay them. */
export const contactView = (viewer: Employee) => {
  const full = can(viewer, "members.contact");
  return {
    phone: (p: string | null) => (full ? p : p ? maskPhone(p) : null),
    account: (a: string | null) => (full ? a : a ? maskAccount(a) : null),
  };
};

/** The order of the member list; the id breaks ties so a member never shows on two pages. */
const MEMBER_ORDER: Record<MemberSort, string> = {
  joined: "u.created_at DESC",
  balance: "u.balance DESC",
  bets: "bets DESC",
  login: "u.last_login_at DESC",
  updated: "profile_updated_at DESC",
};

export async function getMembers({ q: search, status, sort, limit, page }: MemberListView) {
  const viewer = await requireEmployee("members.view");
  await io();
  const found = memberSearchWhere(search);
  const where = `u.role = 'member' AND u.is_simulated = 0 ${found ? `AND ${found.sql}` : ""}`;
  const params = found?.params ?? [];
  // Anything that is neither active nor closed counts as suspended, as the badges show it.
  const kind = "CASE WHEN u.status IN ('active','closed') THEN u.status ELSE 'suspended' END";
  const groups = await q<{ kind: "active" | "suspended" | "closed"; n: number }>(
    `SELECT ${kind} AS kind, COUNT(*) AS n FROM users u WHERE ${where} GROUP BY kind`,
    ...params,
  );
  const counts = { all: 0, active: 0, suspended: 0, closed: 0 };
  for (const g of groups) {
    counts[g.kind] = Number(g.n);
    counts.all += Number(g.n);
  }
  const total = counts[status];
  const pages = Math.max(1, Math.ceil(total / limit));
  const current = Math.min(page, pages);
  type ListRow = {
    id: number;
    phone: string | null;
    name: string;
    status: string;
    balance: number;
    created_at: number;
    last_login_at: number | null;
    profile_updated_at: number | null;
    profile_updated_by: number | null;
    updated_by_name: string | null;
    bets: number | null;
    bank_code: string | null;
    bank_account: string | null;
    bank_name: string | null;
    game_username: string | null;
  };
  // When a member's details last changed, and the staff member who changed them (none: the member did).
  const changed = {
    yes: `u.profile_updated_at, u.profile_updated_by,
          (SELECT COALESCE(e.username, e.name) FROM employees e WHERE e.id = u.profile_updated_by) AS updated_by_name`,
    no: "NULL AS profile_updated_at, NULL AS profile_updated_by, NULL AS updated_by_name",
  };
  const read = (updated: string) =>
    q<ListRow>(
      `SELECT u.id, u.phone, u.name, u.status, u.balance, u.created_at, u.last_login_at, ${updated}, u.bank_code, u.bank_account, u.bank_name,
              (SELECT SUM(s.bets) FROM game_daily_stats s WHERE s.user_id = u.id) AS bets,
              (SELECT g.username FROM game_accounts g WHERE g.user_id = u.id) AS game_username
       FROM users u WHERE ${where} ${status === "all" ? "" : `AND ${kind} = ?`}
       ORDER BY ${MEMBER_ORDER[sort]}, u.id DESC LIMIT ? OFFSET ?`,
      ...params,
      ...(status === "all" ? [] : [status]),
      limit,
      (current - 1) * limit,
    );
  // The column comes with migration 25: before it, no member has a time of change yet.
  const rows = await read(changed.yes).catch((error: { errno?: number }) => (error?.errno === 1054 ? read(changed.no) : Promise.reject(error)));
  // Warnings for the rows on this page: blocklist matches (checked on the real details).
  const people = new Map<number, Identity>(
    rows.map((r) => [r.id, { phone: r.phone, bankCode: r.bank_code, bankAccount: r.bank_account, name: r.name, bankName: r.bank_name }]),
  );
  const blocked = rows.length ? await blockedAmong(people) : new Set<number>();
  const view = contactView(viewer);
  const first = (current - 1) * limit;
  // `no` is the row's position in the whole filtered list, so it carries on across pages.
  return {
    // The bank account in full only for staff who may contact or pay members, like the phone.
    members: rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      balance: r.balance,
      bets: r.bets,
      created_at: r.created_at,
      last_login_at: r.last_login_at,
      updated_at: r.profile_updated_at === null ? null : Number(r.profile_updated_at),
      /** who changed the details last: a staff member's name, or null when the member did */
      updated_by: r.profile_updated_by === null ? null : (r.updated_by_name ?? `#${r.profile_updated_by}`),
      bank_code: r.bank_code,
      bank_account: view.account(r.bank_account),
      no: first + i + 1,
      phone: view.phone(r.phone),
      blocked: blocked.has(r.id),
      /** the pussy888 player name, or null before the member has one */
      gameUser: r.game_username,
    })),
    counts,
    total,
    page: current,
    pages,
  };
}

export async function getMember(userId: number) {
  const viewer = await requireEmployee("members.view");
  await io();
  const user = await q1<{
    id: number;
    phone: string | null;
    name: string;
    role: string;
    status: string;
    bank_code: string | null;
    bank_account: string | null;
    bank_name: string | null;
    ref_code: string;
    balance: number;
    cashback_balance: number;
    affiliate_balance: number;
    turnover_required: number;
    created_at: number;
    last_login_at: number | null;
    last_ip: string | null;
    upline1_id: number | null;
    staff_note: string | null;
    first_deposit_at: number | null;
    closed_at: number | null;
    closed_by: number | null;
    close_reason: string | null;
  }>(
    `SELECT id, phone, name, role, status, bank_code, bank_account, bank_name, ref_code, balance, cashback_balance, affiliate_balance,
            turnover_required, created_at, last_login_at, last_ip, upline1_id, staff_note, first_deposit_at, closed_at, closed_by, close_reason
     FROM users WHERE id = ? AND role = 'member'`,
    userId,
  );
  if (!user) return null;
  const since = addDays(dayKey(Date.now()), -29);
  const [totals, money, days, tx, upline, adjustments, closedBy, account, transfers] = await Promise.all([
    q1<{ bets: number | null; house: number | null; n: number }>(
      "SELECT SUM(bets) AS bets, SUM(house_win) AS house, COUNT(*) AS n FROM game_daily_stats WHERE user_id = ?",
      userId,
    ),
    q1<{ dep: number | null; wd: number | null }>(
      `SELECT (SELECT SUM(amount) FROM deposits WHERE user_id = ? AND status = 'approved') AS dep,
              (SELECT SUM(amount) FROM withdrawals WHERE user_id = ? AND status = 'approved') AS wd`,
      userId,
      userId,
    ),
    q<{ day_key: string; bets: number; house_win: number }>(
      "SELECT day_key, bets, house_win FROM game_daily_stats WHERE user_id = ? AND day_key >= ? ORDER BY day_key DESC",
      userId,
      since,
    ),
    q<{
      id: number;
      wallet: string;
      type: string;
      amount: number;
      balance_after: number;
      ref: string | null;
      note: string | null;
      created_at: number;
      actor_id: number | null;
      staff: string | null;
    }>(
      `SELECT t.id, t.wallet, t.type, t.amount, t.balance_after, t.ref, t.note, t.created_at, t.actor_id, COALESCE(s.username, s.name) AS staff
       FROM transactions t LEFT JOIN employees s ON s.id = t.actor_id
       WHERE t.user_id = ? ORDER BY t.created_at DESC, t.id DESC LIMIT 20`,
      userId,
    ),
    user.upline1_id
      ? q1<{ id: number; phone: string | null; name: string }>("SELECT id, phone, name FROM users WHERE id = ?", user.upline1_id)
      : Promise.resolve(undefined),
    // Every staff change to this member's balance: who, how much, and why.
    q<{ id: number; amount: number; balance_after: number; note: string | null; created_at: number; staff: string | null }>(
      `SELECT t.id, t.amount, t.balance_after, t.note, t.created_at, COALESCE(s.username, s.name) AS staff
       FROM transactions t LEFT JOIN employees s ON s.id = t.actor_id
       WHERE t.user_id = ? AND t.type = 'adjust' ORDER BY t.id DESC LIMIT 50`,
      userId,
    ),
    user.closed_by ? q1<{ name: string }>("SELECT COALESCE(username, name) AS name FROM employees WHERE id = ?", user.closed_by) : Promise.resolve(undefined),
    q1<{ username: string; status: "active" | "disabled"; created_at: number }>("SELECT username, status, created_at FROM game_accounts WHERE user_id = ?", userId),
    q<TransferRow & { staff: string | null }>(
      `SELECT t.*, COALESCE(s.username, s.name) AS staff FROM game_transfers t LEFT JOIN employees s ON s.id = t.actor_id
       WHERE t.user_id = ? ORDER BY t.id DESC LIMIT 20`,
      userId,
    ),
  ]);
  const view = contactView(viewer);
  const [points, pointRule, blocks, live, level, lastChange, editRows] = await Promise.all([
    pointsOf(userId, 50),
    getSetting("points"),
    // Checked on the real details, before anything is masked for this viewer.
    blocksFor({ phone: user.phone, bankCode: user.bank_code, bankAccount: user.bank_account, name: user.name, bankName: user.bank_name }),
    // The credit in the game, asked live (a slow or failing pussy888 only blanks this box).
    account ? liveGameUser(account.username) : Promise.resolve(null),
    // The VIP level (null while levels are off; the table may not exist before its migration ran).
    tolerateMissingTable(() => memberLevel(userId), null),
    // When the details last changed and who changed them (no staff: the member did); columns of migration 25.
    tolerateMissingColumn(
      () =>
        q1<{ at: number | null; by_id: number | null; by_name: string | null }>(
          `SELECT u.profile_updated_at AS at, u.profile_updated_by AS by_id, COALESCE(e.username, e.name) AS by_name
           FROM users u LEFT JOIN employees e ON e.id = u.profile_updated_by WHERE u.id = ?`,
          userId,
        ),
      undefined,
    ),
    // Staff edits of this member's details, newest first.
    q<{ action: string; detail: string | null; created_at: number; actor: string | null }>(
      `SELECT a.action, a.detail, a.created_at, COALESCE(e.username, e.name) AS actor
       FROM audit_log a LEFT JOIN employees e ON e.id = a.actor_id
       WHERE a.target = ? AND a.action IN (${MEMBER_EDIT_ACTIONS.map(() => "?").join(", ")})
       ORDER BY a.created_at DESC, a.id DESC LIMIT 30`,
      `user:${userId}`,
      ...MEMBER_EDIT_ACTIONS,
    ),
  ]);
  // Phone numbers and bank accounts in the history are shown as the rest of the page shows them.
  const edits = editRows.flatMap((r) => {
    const e = memberEditOf({ ...r, detail: json.parse<unknown>(r.detail, null) });
    if (!e) return [];
    const shown = (field: string, v: string | null) => (field === "phone" ? view.phone(v) : field === "bank_account" ? view.account(v) : v);
    return [{ ...e, fields: e.fields.map((f) => ({ ...f, before: shown(f.field, f.before), after: shown(f.field, f.after) })) }];
  });
  const others = can(viewer, "members.block") ? await othersBlocked(blocks, userId) : new Map<number, number>();
  return {
    user: { ...user, phone: view.phone(user.phone), bank_account: view.account(user.bank_account), closed_by_name: closedBy?.name ?? null },
    /** when the member's details last changed, and the staff member who did it (null: the member) */
    lastChange: lastChange?.at ? { at: Number(lastChange.at), by: lastChange.by_id === null ? null : (lastChange.by_name ?? `#${lastChange.by_id}`) } : null,
    edits,
    level: level && { name: level.tier.name, index: level.index, bets: level.bets, next: level.next && { name: level.next.name, minBets: level.next.minBets } },
    points: points.points,
    pointMoves: points.moves.map((m) => ({ ...m, before: Number(m.balance_after) - Number(m.amount) })),
    pointRule,
    /** the member's pussy888 account, with the credit in it when pussy888 answered */
    game: account
      ? {
          username: account.username,
          status: account.status,
          createdAt: Number(account.created_at),
          live: live && "user" in live ? live.user : null,
          error: live && "error" in live ? live.error : null,
        }
      : null,
    transfers: transfers.map((t) => ({
      id: Number(t.id),
      orderId: t.order_id,
      amount: Number(t.amount),
      reason: t.reason,
      status: t.status,
      message: redact(t.message, pussy888Hidden()),
      gameBalance: t.game_balance === null ? null : Number(t.game_balance),
      createdAt: Number(t.created_at),
      staff: t.staff,
    })),
    /** the last 30 days of play, from pussy888's reports */
    days: days.map((d) => ({ day: d.day_key, bets: Number(d.bets), houseWin: Number(d.house_win) })),
    /** blocklist entries this member matches; phone and account shown only to members.contact */
    blocks: blocks.map((b) => ({
      id: b.id,
      kind: b.kind,
      bankCode: b.bank_code,
      display: b.kind === "phone" ? (view.phone(b.display) ?? "") : b.kind === "bank" ? (view.account(b.display) ?? "") : b.display,
      reason: b.reason,
      createdAt: b.created_at,
      creator: b.creator,
      /** other members this entry also blocks (counted only for staff who may lift it) */
      others: others.get(b.id) ?? 0,
    })),
    adjustments: adjustments.map((a) => ({ ...a, before: Number(a.balance_after) - Number(a.amount) })),
    totals: {
      bets: Number(totals?.bets ?? 0),
      houseWin: Number(totals?.house ?? 0),
      days: Number(totals?.n ?? 0),
      deposits: money?.dep ?? 0,
      withdrawals: money?.wd ?? 0,
    },
    tx,
    upline: upline ? { ...upline, phone: view.phone(upline.phone) } : null,
    can: {
      manage: can(viewer, "members.manage"),
      adjust: can(viewer, "members.adjust"),
      edit: can(viewer, "members.edit"),
      close: can(viewer, "members.delete"),
      points: can(viewer, "members.points"),
      block: can(viewer, "members.block"),
      /** see and reset the pussy888 password, create the game account, lock it */
      game: can(viewer, "games.manage"),
      /** editors without this see blank phone/account fields ("keep") instead of the full values */
      contact: can(viewer, "members.contact"),
    },
  };
}

/** pussy888's answer for one player, never throwing: a page must render while pussy888 is slow or down. */
async function liveGameUser(username: string): Promise<{ user: GameUser } | { error: string } | null> {
  try {
    const user = await getUser(username);
    return user ? { user } : { error: "missing" };
  } catch (error) {
    return { error: error instanceof Error ? error.message.slice(0, 120) : "error" };
  }
}

export async function getAdminContent() {
  await requireEmployee("promotions.manage");
  await io();
  const [promotions, vouchers] = await Promise.all([
    q<{
      id: number;
      title: string;
      summary: string;
      details: string;
      bonus_percent: number;
      max_bonus: number;
      min_deposit: number;
      turnover_x: number;
      once_per_user: number;
      /** migration 23 */
      away_days?: number;
      active: number;
      sort: number;
      i18n: string | null;
      image: string | null;
    }>("SELECT * FROM promotions ORDER BY sort, id"),
    q<{ id: number; code: string; value: number; max_uses: number; used: number; expires_at: number | null; active: number; note: string | null }>(
      "SELECT * FROM vouchers ORDER BY created_at DESC LIMIT 200",
    ),
  ]);
  return {
    promotions: promotions.map(({ i18n, ...p }) => ({ ...p, away_days: Number(p.away_days ?? 0), i18n: json.parse<Record<string, Record<string, string>>>(i18n, {}) })),
    vouchers,
  };
}

/** The member site's lobby games (and whether new pictures go to the CDN). */
export async function getAdminLobby() {
  await requireEmployee("content.manage");
  await io();
  const games = await tolerateMissingTable<Awaited<ReturnType<typeof listLobbyGames>> | null>(() => listLobbyGames(), null);
  return { games: games ?? [], ready: games !== null, cdn: cdnReady() };
}

/** The ticker page: its settings, with the messages as the home page shows them (the old announcement until the first save). */
export async function getTickerPage() {
  await requireEmployee("content.manage");
  await io();
  const s = await getSettings();
  const notes = tickerNotes(s.ticker, s.site);
  return { ticker: { ...s.ticker, notes }, legacy: s.ticker.notes === null && notes.length > 0, now: Date.now() };
}

/** The popup page: the announcements, and the member site's theme so the preview wears its colours. */
export async function getPopupPage() {
  await requireEmployee("content.manage");
  await io();
  const s = await getSettings();
  return { popup: readLoginPopup(s.loginPopup), theme: s.theme.id };
}

export async function getAllSettings() {
  const viewer = await requireEmployee("settings.manage");
  await io();
  const s = await getSettings();
  return {
    site: s.site,
    wallet: s.wallet,
    rewards: s.rewards,
    points: s.points,
    theme: s.theme.id,
    canTheme: can(viewer, "theme.manage"),
    production: s.install.mode === "production",
    smsReady: smsConfigured(),
    levelsOn: s.activities.levels.enabled,
  };
}

export async function getAudit({ limit = 200, actorId, action }: { limit?: number; actorId?: number; action?: string } = {}) {
  await requireEmployee("audit.view");
  await io();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (actorId) {
    where.push("a.actor_id = ?");
    params.push(actorId);
  }
  if (action && /^[a-z0-9.]{2,40}$/.test(action)) {
    where.push("a.action LIKE ?");
    params.push(`${action}%`);
  }
  const rows = await q<{
    id: number;
    actor_id: number | null;
    action: string;
    target: string | null;
    detail: string | null;
    ip: string | null;
    ua: string | null;
    seq: number | null;
    created_at: number;
    actor: string | null;
  }>(
    `SELECT a.id, a.actor_id, a.action, a.target, a.detail, a.ip, a.ua, a.seq, a.created_at, COALESCE(u.username, u.name) AS actor
     FROM audit_log a LEFT JOIN employees u ON u.id = a.actor_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    ...params,
    limit,
  );
  return rows.map((a) => ({ ...a, detail: a.detail ? json.parse<unknown>(a.detail, a.detail) : null }));
}

/** Website bank accounts with balances, and the move history of one of them. */
export async function getBanksPage(selected?: number) {
  const viewer = await requireEmployee("banks.view");
  await io();
  const accounts = await listBankAccounts({ includeArchived: true });
  const current = accounts.find((a) => a.id === selected) ?? accounts.find((a) => a.archivedAt === null) ?? null;
  // LINE bindings (migration 19): the bank's LINE account per deposit account, and when it last reported money.
  const ready = await tolerateMissingColumn(async () => (await q("SELECT notify_mid FROM bank_accounts LIMIT 0"), true), false);
  const mids = [...new Set(accounts.flatMap((a) => (a.notify ? [a.notify.mid] : [])))];
  const [names, last, contacts] = await Promise.all([
    mids.length ? q<{ mid: string; name: string }>("SELECT mid, name FROM line_contacts WHERE mid IN (?)", mids) : Promise.resolve([]),
    ready
      ? tolerateMissingTable(
          () => q<{ id: number; at: number }>("SELECT bank_account_id AS id, MAX(received_at) AS at FROM bank_notices WHERE kind = 'incoming' AND bank_account_id IS NOT NULL GROUP BY bank_account_id"),
          [],
        )
      : Promise.resolve([]),
    // Only the owner binds: only they see the LINE contacts kept.
    ready && viewer.isOwner ? listContacts().then((list) => list.filter((c) => c.recorded).map((c) => ({ mid: c.mid, name: c.name }))) : Promise.resolve([]),
  ]);
  return {
    accounts,
    current,
    moves: current ? await bankMoves(current.id, 200) : [],
    can: { manage: can(viewer, "banks.manage"), adjust: can(viewer, "banks.adjust") },
    line: {
      ready,
      canBind: viewer.isOwner,
      contacts,
      names: Object.fromEntries(names.map((n) => [n.mid, n.name])) as Record<string, string>,
      lastNotice: Object.fromEntries(last.map((l) => [Number(l.id), Number(l.at)])) as Record<number, number>,
    },
  };
}

/** Every bank in the members' order: on or off, how many members linked it, and whether a payment gateway takes it (QR). */
export async function getBankListPage() {
  const viewer = await requireEmployee("banks.view");
  await io();
  const [setting, counts] = await Promise.all([
    getSetting("banks"),
    q<{ bank_code: string; n: number }>("SELECT bank_code, COUNT(*) AS n FROM users WHERE role = 'member' AND bank_code IS NOT NULL GROUP BY bank_code"),
  ]);
  const members = new Map(counts.map((r) => [r.bank_code, Number(r.n)]));
  return {
    can: { manage: can(viewer, "banks.manage") },
    banks: bankList(setting).map((b) => ({
      code: b.code,
      on: b.on,
      members: members.get(b.code) ?? 0,
      qr: PROVIDER_IDS.some((id) => providerOf(id)?.platformOf(b.code)),
    })),
  };
}

/** The last result of the hash-chain check (null until the scheduler has run it once). */
export async function getAuditIntegrity() {
  await requireEmployee("audit.view");
  await io();
  return auditIntegrity();
}

export async function getAdminBanners() {
  await requireEmployee("content.manage");
  await io();
  return listBanners();
}

export async function getStaffPage() {
  const viewer = await requireEmployee("staff.manage");
  await io();
  const [staff, roles] = await Promise.all([listStaff(), listRoles()]);
  // Every account, deleted ones too: a past sign-in keeps its name.
  const logins = await recentStaffSignIns(await listStaffNames(), 60);
  return { viewer: { id: viewer.id, isOwner: viewer.isOwner, permissions: viewer.permissions }, staff, roles, logins };
}

/** The signed-in staff member's own security page (password, two-step sign-in). */
export async function getOwnSecurity() {
  const viewer = await requireEmployeeAllowingPasswordChange();
  await io();
  const [row, site] = await Promise.all([q1<{ totp_enabled: number }>("SELECT totp_enabled FROM employees WHERE id = ?", viewer.id), getSetting("site")]);
  return { viewer, totpEnabled: row?.totp_enabled === 1, totpRequired: site.staffTotpRequired, mustSetUpTotp: await needsTotpSetup(viewer) };
}

/** Like requireEmployee, but lets staff who must change their password reach the page that does it. */
export async function requireEmployeeAllowingPasswordChange() {
  const viewer = await getEmployee();
  if (!viewer) redirect(await loginUrl("/security"));
  return viewer;
}

/** The blocklist page: active entries (optionally one kind or matching a search) and recently lifted ones. */
export async function getBlocklistPage({ kind, search }: { kind?: string; search?: string }) {
  const viewer = await requireEmployee("members.block");
  await io();
  const data = await listBlocks({ kind: isBlockKind(kind) ? kind : undefined, search: search?.slice(0, 60) });
  const view = contactView(viewer);
  // Staff without members.contact see blocked phones and accounts masked, like everywhere else.
  const shown = (b: BlockRow) => ({
    ...b,
    display: b.kind === "phone" ? (view.phone(b.display) ?? "") : b.kind === "bank" ? (view.account(b.display) ?? "") : b.display,
  });
  return { ...data, active: data.active.map(shown), removed: data.removed.map(shown) };
}

/** The activities page: settings and what the activities cost. */
export async function getAdminActivities() {
  await requireEmployee("promotions.manage");
  await io();
  const [settings, rule, ready] = await Promise.all([
    getSetting("activities"),
    getSetting("points"),
    // The activity tables come with the back office's migrations: until then saving works, playing does not.
    tolerateMissingTable(async () => (await q1("SELECT 1 AS x FROM wheel_spins LIMIT 1"), true), false),
  ]);
  return { settings, pointRule: rule, ready };
}

/**
 * The pussy888 page: whether the connection is configured and answering, the agent's credit, transfers
 * that need a look (unanswered, refused), the latest transfers, and play per day from the reports.
 */
export async function getAdminGame() {
  const viewer = await requireEmployee("games.manage");
  await io();
  const now = Date.now();
  const cfg = pussy888Config();
  const since = addDays(dayKey(now), -13);
  const [agent, open, recent, daily, accounts, sync, todayMoves] = await Promise.all([
    cfg
      ? getAgent().then(
          (a) => ({ ok: true as const, balance: a.balance, credits: a.credits }),
          // What went wrong stays in the server log: it can name the agent account and pussy888's address.
          (error: unknown) => (console.error("[pussy888] agent:", error instanceof Error ? error.message : error), { ok: false as const }),
        )
      : Promise.resolve(null),
    q<TransferRow & { name: string; phone: string | null }>(
      `SELECT t.*, u.name, u.phone FROM game_transfers t JOIN users u ON u.id = t.user_id
       WHERE t.status IN ('pending','unknown') OR (t.status IN ('failed','returned') AND t.created_at >= ?)
       ORDER BY t.id DESC LIMIT 50`,
      now - 7 * 86_400_000,
    ),
    q<TransferRow & { name: string; phone: string | null; staff: string | null }>(
      `SELECT t.*, u.name, u.phone, COALESCE(s.username, s.name) AS staff FROM game_transfers t JOIN users u ON u.id = t.user_id
       LEFT JOIN employees s ON s.id = t.actor_id ORDER BY t.id DESC LIMIT 50`,
    ),
    q<{ day_key: string; players: number; bets: number | null; house: number | null }>(
      `SELECT day_key, COUNT(*) AS players, SUM(bets) AS bets, SUM(house_win) AS house FROM game_daily_stats
       WHERE day_key >= ? GROUP BY day_key ORDER BY day_key DESC`,
      since,
    ),
    q1<{ n: number; disabled: number | null }>("SELECT COUNT(*) AS n, SUM(status = 'disabled') AS disabled FROM game_accounts"),
    lastStatsSync(),
    q1<{ into: number | null; out: number | null }>(
      `SELECT SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS \`into\`, SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS \`out\`
       FROM game_transfers WHERE status = 'done' AND created_at >= ?`,
      dayStartMs(dayKey(now)),
    ),
  ]);
  const view = contactView(viewer);
  const shape = (t: TransferRow & { name: string; phone: string | null; staff?: string | null }) => ({
    id: Number(t.id),
    orderId: t.order_id,
    userId: t.user_id,
    name: t.name,
    phone: view.phone(t.phone),
    username: t.username,
    amount: Number(t.amount),
    reason: t.reason,
    status: t.status,
    code: t.code,
    message: redact(t.message, pussy888Hidden()),
    checks: Number(t.checks),
    createdAt: Number(t.created_at),
    staff: t.staff ?? null,
  });
  return {
    configured: !!cfg,
    bahtPerCredit: cfg?.bahtPerCredit ?? null,
    secretReady: gameSecretReady(),
    agent,
    accounts: { total: Number(accounts?.n ?? 0), disabled: Number(accounts?.disabled ?? 0) },
    today: { into: Number(todayMoves?.into ?? 0), out: Number(todayMoves?.out ?? 0) },
    sync,
    open: open.map(shape),
    recent: recent.map(shape),
    daily: daily.map((d) => ({ day: d.day_key, players: Number(d.players), bets: Number(d.bets ?? 0), houseWin: Number(d.house ?? 0) })),
  };
}

