"use server";

import type { ActivitySettings } from "@/domain/activities";
import { activityProblem, readActivity, type ActivityKind } from "@/domain/activity-input";
import { isBlockKind } from "@/domain/blocklist";
import { BANKS } from "@/domain/banks";
import { addBlock, blockMember, removeBlock, type BlockError, removeBlocks } from "@/server/services/blocklist";
import type { Dict } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { payPlace, settleWeek, skipPlace } from "@/server/services/tournament";
import { serverI18n } from "@/i18n/server";
import { cleanContentI18n } from "@/server/content-i18n";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { pointRuleProblem, pointsAdjustProblem, type PointRule } from "@/domain/points";
import { ADJUST_CEILING, adjustLimitError } from "@/core/rules/adjust";
import { formatBaht } from "@/core/rules/money";
import type { Permission } from "@/domain/permissions";
import { isThemeId } from "@/domain/themes";
import { avatarOf, isAvatar } from "@/domain/avatar";
import { auditText, cleanBrandText, isBrandSlot, type BrandSlot, type BrandText } from "@/domain/branding";
import type { ActionResult } from "@/lib/action";
import { json, q1, run, tx } from "@/server/db";
import type { RewardSettings, SiteSettings, WalletSettings } from "@/server/catalog";
import { clientInfo } from "@/server/request";
import { InsufficientPointsError, awardPoints, movePoints, pointsNotMigrated } from "@/server/services/points";
import { audit, changes } from "@/server/services/audit";
import { hashPassword, type Employee } from "@/server/services/employee-auth";
import { revokeAllMemberSessions } from "@/server/services/member-sessions";
import { deleteBanner, moveBanner, saveBanner, setBannerImage } from "@/server/services/banners";
import { POPUP_SLIDES_MAX, SLIDE_ID, cleanSlideFields } from "@/domain/login-popup";
import { deleteSlide, moveSlide, saveSlide, setPopupEnabled, setSlideOn, type PopupError, type SlideImage } from "@/server/services/login-popup";
import { adjustBankAccount, archiveBankAccount, saveBankAccount, type BankAccountInput, type BankError } from "@/server/services/banks";
import { approveDeposit, approveWithdrawal, pendingCounts, rejectDeposit, rejectWithdrawal } from "@/server/services/finance";
import { closeMember, reopenMember, touchMember, updateMember, type MemberEdit, type MemberEditError } from "@/server/services/members";
import { limitLocal } from "@/server/services/ratelimit";
import { saveActivity } from "@/server/services/activity-settings";
import { getSettings, setSetting } from "@/server/services/settings";
import { createStaff, deleteRole, deleteStaff, resetStaffPassword, resetStaffTotp, saveRole, updateStaff } from "@/server/services/employees";
import { InsufficientFundsError, move } from "@/server/services/wallet";
import { removeImage, saveImage } from "@/server/uploads";
import { updateBranding } from "@/server/services/branding";
import { invalidate } from "@/server/cache";
import { employeeFor, getEmployee, needsTotpSetup } from "@/server/session";
import { ensureGameAccount, gamePasswordOf, setGameAccountEnabled, setGamePassword } from "@/server/services/game-accounts";
import { gameBalanceOf, pullFromGame, pushToGame, reconcileTransfers, type PushOutcome } from "@/server/services/game-wallet";
import { gameStep, pussy888Ready } from "@/server/pussy888";
import { lobbyGameProblem } from "@/domain/lobby";
import { deleteLobbyGame, moveLobbyGame, saveLobbyGame, setLobbyGameImage } from "@/server/services/lobby";
import type { GatewayInput } from "@/domain/payment-gateways";
import { moveBank, switchBank, type BankListError } from "@/server/services/bank-list";
import { saveTicker } from "@/server/services/ticker";
import { dismissNotice, linkNotice } from "@/server/services/bank-notices";
import { retryTelegram, saveTelegram, testTelegram, type TelegramInput } from "@/server/services/telegram";
import { sendWithdrawalToGateway } from "@/server/services/payouts";
import { agentCovers, agentView, type AgentView } from "@/server/services/agent-credit";
import { cleanBroadcast, parseAudience } from "@/domain/push";
import { audienceSize, cancelBroadcast, createBroadcast, pushConfig } from "@/server/services/push";
import { archiveGateway, checkGateway, renewGatewayToken, saveGateway, setGatewayLogo, type GatewaySaveError } from "@/server/services/payment-gateways";

const done = (message: string): ActionResult => {
  refresh();
  return { ok: true, message };
};

/** The employee when they hold `need` and are not flooding the server; otherwise a refusal. `e` is the messages in the request's language. */
async function gate(need: Permission): Promise<{ viewer: Employee; ip: string | null; e: Dict["errors"] } | { refusal: { ok: false; error: string } }> {
  const [viewer, { t }] = await Promise.all([employeeFor(need), serverI18n()]);
  const e = t.errors;
  if (!viewer) {
    const employee = await getEmployee();
    // Employees who must first set up 2-step sign-in are told so, not that they lack the permission.
    if (employee && !employee.mustChangePassword && (await needsTotpSetup(employee))) return { refusal: { ok: false, error: e.admin.totpRequired } };
    // A signed-in employee trying something they may not do is worth a line in the audit log.
    // Capped per person, so hammering a forbidden action cannot flood the log.
    if (employee && limitLocal(`denied:${employee.id}`, 20, 60_000).ok) await audit(employee.id, "denied", `perm:${need}`).catch(() => {});
    return { refusal: { ok: false, error: fmt(e.generic.denied, { perm: t.admin.shell.perms[need] ?? need }) } };
  }
  if (!limitLocal(`staff:${viewer.id}`, 120, 60_000).ok) return { refusal: { ok: false, error: e.generic.tooFast } };
  return { viewer, ip: (await clientInfo()).ip, e };
}

const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

/** { site: { phone } } → { "site.phone" }, so edit logs show each changed setting on its own. */
function flat(obj: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, flat(v as Record<string, unknown>, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = v;
  }
  return out;
}

/* ---------- members ---------- */

export async function adjustBalanceAction(userId: number, amountBaht: number, note: string): Promise<ActionResult> {
  const g = await gate("members.adjust");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const amount = Math.round(Number(amountBaht) * 100);
  if (!Number.isInteger(amount)) return { ok: false, error: g.e.admin.adjustAmount };
  const { wallet } = await getSettings();
  const limit = adjustLimitError(amount, wallet);
  if (limit === "zero") return { ok: false, error: g.e.admin.adjustAmount };
  if (limit) return { ok: false, error: fmt(g.e.admin.adjustLimit, { min: formatBaht(wallet.adjustMin), max: formatBaht(wallet.adjustMax) }) };
  if (amount > 0) {
    // Credit added here goes on into the game from the agent's credit: only when the agent has it.
    const short = await agentShort(amount, g.e);
    if (short) return { ok: false, error: short };
  }
  const reason = String(note ?? "")
    .trim()
    .slice(0, 120);
  if (reason.length < 3) return { ok: false, error: g.e.admin.adjustReason };
  const target = await q1<{ role: string; status: string }>("SELECT role, status FROM users WHERE id = ?", userId);
  if (target?.role !== "member") return { ok: false, error: g.e.admin.adjustMemberOnly };
  if (target.status === "closed") return { ok: false, error: g.e.admin.memberAlreadyClosed };
  let earned = 0;
  if (amount < 0) {
    // The member's credit is in the game: a deduction takes it out of there first, then off the ledger.
    const site = Number((await q1<{ balance: number }>("SELECT balance FROM users WHERE id = ?", userId))?.balance ?? 0);
    // Credit moves in whole hundredths of a credit: take a little more if needed; the rest stays in the website wallet.
    const need = Math.ceil(Math.max(0, -amount - site) / gameStep()) * gameStep();
    const deduct = async () => {
      await move(userId, "balance", amount, "adjust", { note: reason, actorId: g.viewer.id });
      await audit(g.viewer.id, "member.adjust", `user:${userId}`, { amount, note: reason, points: 0 }, Date.now(), g.ip);
    };
    try {
      if (need <= 0) await tx(deduct);
      else {
        if (!pussy888Ready()) return { ok: false, error: g.e.game.notConfigured };
        const pulled = await pullFromGame(userId, need, { reason: "adjust", actorId: g.viewer.id, ip: g.ip, ref: "ADJ" }, deduct);
        if (pulled.status === "failed") {
          const why = { inGame: g.e.game.inGame, insufficient: g.e.admin.adjustInsufficient, noAccount: g.e.game.noAccount, none: g.e.game.noAccount, rejected: g.e.game.refused }[pulled.reason];
          return { ok: false, error: why };
        }
        if (pulled.status === "unknown") return { ok: false, error: g.e.game.pullLater };
      }
    } catch (e) {
      if (e instanceof InsufficientFundsError) return { ok: false, error: g.e.admin.adjustInsufficient };
      throw e;
    }
    return done(fmt(g.e.admin.adjusted, { amount: formatBaht(amount) }));
  }
  await tx(async () => {
    await move(userId, "balance", amount, "adjust", { note: reason, actorId: g.viewer.id });
    // Credit added through the back office earns points like a deposit (a deduction takes none back).
    earned = await awardPoints(userId, amount, "topup", { note: reason, actorId: g.viewer.id });
    await audit(g.viewer.id, "member.adjust", `user:${userId}`, { amount, note: reason, points: earned }, Date.now(), g.ip);
  });
  const game = await intoGame(userId, g.e, g, "adjust", "ADJ");
  const message = fmt(g.e.admin.adjusted, { amount: `+${formatBaht(amount)}` });
  return done(withGame(earned > 0 ? `${message} ${fmt(g.e.admin.pointsEarned, { n: earned.toLocaleString("en-US") })}` : message, game));
}

/** Add or deduct a member's points by hand. Needs members.points and a reason; never below zero. */
export async function adjustPointsAction(userId: number, delta: number, note: string): Promise<ActionResult> {
  const g = await gate("members.points");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const amount = Number(delta);
  const problem = pointsAdjustProblem(amount);
  if (problem) return { ok: false, error: g.e.admin.pointsAmount };
  const reason = String(note ?? "")
    .trim()
    .slice(0, 120);
  if (reason.length < 3) return { ok: false, error: g.e.admin.adjustReason };
  const target = await q1<{ role: string; status: string }>("SELECT role, status FROM users WHERE id = ?", userId);
  if (target?.role !== "member") return { ok: false, error: g.e.admin.adjustMemberOnly };
  if (target.status === "closed") return { ok: false, error: g.e.admin.memberAlreadyClosed };
  let balance = 0;
  try {
    await tx(async () => {
      balance = await movePoints(userId, amount, "adjust", { note: reason, actorId: g.viewer.id });
      await audit(g.viewer.id, "member.points", `user:${userId}`, { points: amount, balance, note: reason }, Date.now(), g.ip);
    });
  } catch (e) {
    if (e instanceof InsufficientPointsError) return { ok: false, error: g.e.admin.pointsInsufficient };
    if (pointsNotMigrated(e)) return { ok: false, error: g.e.admin.pointsNotReady };
    throw e;
  }
  return done(fmt(g.e.admin.pointsAdjusted, { n: `${amount > 0 ? "+" : ""}${amount.toLocaleString("en-US")}`, balance: balance.toLocaleString("en-US") }));
}

export async function setMemberStatusAction(userId: number, status: "active" | "suspended"): Promise<ActionResult> {
  const g = await gate("members.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId) || (status !== "active" && status !== "suspended")) return { ok: false, error: g.e.generic.invalid };
  // A closed account only reopens through reopenMemberAction (members.delete), never through suspend/activate.
  const changed = (await run("UPDATE users SET status = ? WHERE id = ? AND role = 'member' AND status <> 'closed'", status, userId)).changes;
  if (!changed) return { ok: false, error: g.e.admin.memberNotFound };
  await touchMember(userId, g.viewer.id);
  if (status === "suspended") await revokeAllMemberSessions(userId);
  // A suspended member cannot play either: their pussy888 account is locked with them (best effort).
  const locked = pussy888Ready() ? await setGameAccountEnabled(userId, status === "active") : { ok: false as const, error: "none" as const };
  await audit(g.viewer.id, "member.status", `user:${userId}`, { status, game: locked.ok ? "changed" : locked.error }, Date.now(), g.ip);
  const message = status === "suspended" ? g.e.admin.suspended : g.e.admin.activated;
  return done(!locked.ok && locked.error === "api" ? `${message} ${g.e.game.lockFailed}` : message);
}

export async function resetMemberPasswordAction(userId: number, password: string): Promise<ActionResult> {
  const g = await gate("members.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  if (typeof password !== "string" || password.length < 8 || password.length > 64) return { ok: false, error: g.e.admin.passwordShort };
  const changed = (await run("UPDATE users SET password_hash = ? WHERE id = ? AND role = 'member'", await hashPassword(password), userId)).changes;
  if (!changed) return { ok: false, error: g.e.admin.memberNotFound };
  await touchMember(userId, g.viewer.id);
  await revokeAllMemberSessions(userId);
  await audit(g.viewer.id, "member.password", `user:${userId}`, undefined, Date.now(), g.ip);
  return done(g.e.admin.passwordReset);
}

export async function saveMemberNoteAction(userId: number, note: string): Promise<ActionResult> {
  const g = await gate("members.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  await run(
    "UPDATE users SET staff_note = ? WHERE id = ? AND role = 'member'",
    String(note ?? "")
      .trim()
      .slice(0, 255) || null,
    userId,
  );
  await audit(g.viewer.id, "member.note", `user:${userId}`, undefined, Date.now(), g.ip);
  return done(g.e.admin.noteSaved);
}

const reasonOf = (v: unknown) =>
  String(v ?? "")
    .trim()
    .slice(0, 200);

export async function updateMemberAction(userId: number, input: MemberEdit, reason: string): Promise<ActionResult> {
  const g = await gate("members.edit");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const why = reasonOf(reason);
  if (why.length < 3) return { ok: false, error: g.e.admin.reasonRequired };
  const r = await updateMember(userId, input ?? {}, why, { id: g.viewer.id, ip: g.ip });
  if (r.ok) return done(g.e.admin.memberUpdated);
  const m: Record<MemberEditError, string> = {
    notFound: g.e.admin.memberNotFound,
    nothing: g.e.admin.memberNothingChanged,
    name: g.e.auth.nameRequired,
    phone: g.e.auth.phoneFormat,
    bank: g.e.admin.bankInvalid,
    account: g.e.auth.accountDigits,
    accountName: g.e.auth.accountName,
    phoneTaken: g.e.admin.memberPhoneTaken,
    bankTaken: g.e.admin.memberBankTaken,
    blocked: g.e.admin.memberBlockedValue,
  };
  return { ok: false, error: m[r.error] };
}

export async function closeMemberAction(userId: number, reason: string): Promise<ActionResult> {
  const g = await gate("members.delete");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const why = reasonOf(reason);
  if (why.length < 3) return { ok: false, error: g.e.admin.reasonRequired };
  // Credit still in the pussy888 game counts as money the member holds: it must be withdrawn first.
  const game = await gameBalanceOf(userId).then(
    (b) => (b ? b.balance : 0),
    () => null,
  );
  const r = await closeMember(userId, why, { id: g.viewer.id, ip: g.ip }, game);
  if (r.ok) {
    if (pussy888Ready()) await setGameAccountEnabled(userId, false).catch(() => null);
    return done(g.e.admin.memberClosed);
  }
  if ("blockers" in r) {
    const { t } = await serverI18n();
    return { ok: false, error: fmt(g.e.admin.memberCloseBlocked, { list: r.blockers.map((b) => t.admin.content.member.blockers[b]).join(", ") }) };
  }
  return { ok: false, error: r.error === "already" ? g.e.admin.memberAlreadyClosed : g.e.admin.memberNotFound };
}

export async function reopenMemberAction(userId: number, reason: string): Promise<ActionResult> {
  const g = await gate("members.delete");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const why = reasonOf(reason);
  if (why.length < 3) return { ok: false, error: g.e.admin.reasonRequired };
  const r = await reopenMember(userId, why, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.memberReopened) : { ok: false, error: g.e.admin.memberNotClosed };
}

/* ---------- website bank accounts ---------- */

const bankMessage = (e: Dict["errors"], error: BankError) =>
  ({
    notFound: e.admin.bankNotFound,
    invalid: e.admin.bankInvalid,
    duplicate: e.admin.bankDuplicate,
    balance: e.admin.bankArchiveBalance,
    open: e.admin.bankArchiveOpen,
    amount: e.admin.bankAmount,
    notifySource: e.admin.bankNotifySource,
    notifyMid: e.admin.bankNotifyMid,
  })[error];

/**
 * `notify` (the form sends it to owners only): the bank's LINE account whose notifications credit deposits
 * to this account. Only an owner binds it: it decides which messages are believed as money.
 */
export async function saveBankAccountAction(id: number | null, input: BankAccountInput, notify?: { source: string | null; mid: string | null }): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isId(id)) return { ok: false, error: g.e.admin.bankNotFound };
  if (notify !== undefined && !g.viewer.isOwner) return { ok: false, error: g.e.admin.bankNotifyOwner };
  const binding =
    notify === undefined
      ? undefined
      : { source: typeof notify?.source === "string" ? notify.source : null, mid: typeof notify?.mid === "string" ? notify.mid : null };
  const r = await saveBankAccount(id, input, { id: g.viewer.id, ip: g.ip }, Date.now(), binding);
  return r.ok ? done(g.e.admin.bankSaved) : { ok: false, error: bankMessage(g.e, r.error) };
}

/* ---------- bank notices (deposits matched from the banks' LINE notifications) ---------- */

const noticeMessage = (e: Dict["errors"], error: string) =>
  (
    ({
      notFound: e.admin.noticeNotFound,
      handled: e.admin.noticeHandled,
      depositNotFound: e.admin.noticeDepositNotFound,
      wrongAccount: e.admin.noticeWrongAccount,
      depositLinked: e.admin.noticeDepositLinked,
      notIncoming: e.admin.noticeNotIncoming,
      reason: e.admin.reasonRequired,
    }) as Record<string, string>
  )[error] ?? error;

export async function linkBankNoticeAction(noticeId: number, depositId: number, reason: string): Promise<ActionResult> {
  const g = await gate("finance.deposit");
  if ("refusal" in g) return g.refusal;
  if (!isId(noticeId) || !isId(depositId)) return { ok: false, error: g.e.admin.noticeNotFound };
  const r = await linkNotice(noticeId, depositId, reasonOf(reason), { id: g.viewer.id, ip: g.ip, name: g.viewer.name });
  return r.ok ? done(g.e.admin.noticeLinked) : { ok: false, error: noticeMessage(g.e, r.error) };
}

export async function dismissBankNoticeAction(noticeId: number, reason: string): Promise<ActionResult> {
  const g = await gate("finance.deposit");
  if ("refusal" in g) return g.refusal;
  if (!isId(noticeId)) return { ok: false, error: g.e.admin.noticeNotFound };
  const r = await dismissNotice(noticeId, reasonOf(reason), { id: g.viewer.id, ip: g.ip, name: g.viewer.name });
  return r.ok ? done(g.e.admin.noticeDismissed) : { ok: false, error: noticeMessage(g.e, r.error) };
}

/* ---------- Telegram ---------- */

const telegramMessage = (e: Dict["errors"], error: string) =>
  (
    ({
      token: e.admin.telegramToken,
      chat: e.admin.telegramChat,
      alertsChat: e.admin.telegramAlertsChat,
      noKey: e.admin.telegramNoKey,
      needToken: e.admin.telegramNeedToken,
    }) as Record<string, string>
  )[error];

const telegramInput = (raw: unknown): TelegramInput => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (k: string, max: number) => (typeof r[k] === "string" ? (r[k] as string).slice(0, max) : "");
  return { enabled: r.enabled === true, clearToken: r.clearToken === true, token: text("token", 120), matchedChat: text("matchedChat", 60), alertsChat: text("alertsChat", 60) };
};

export async function saveTelegramAction(raw: unknown): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  const r = await saveTelegram(telegramInput(raw), { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.telegramSaved) : { ok: false, error: telegramMessage(g.e, r.error) };
}

export async function testTelegramAction(raw: unknown): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  if (!limitLocal(`telegram-test:${g.viewer.id}`, 6, 60_000).ok) return { ok: false, error: g.e.generic.tooFast };
  const r = await testTelegram(telegramInput(raw));
  return r.ok ? { ok: true, message: g.e.admin.telegramTestOk } : { ok: false, error: telegramMessage(g.e, r.error) ?? fmt(g.e.admin.telegramTestFailed, { error: r.error }) };
}

export async function retryTelegramAction(): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  const n = await retryTelegram();
  await audit(g.viewer.id, "telegram.retry", "settings:telegram", { messages: n }, Date.now(), g.ip);
  return done(fmt(g.e.admin.telegramRetried, { n }));
}

/* ---------- phone notifications (broadcasts) ---------- */

/** Members a broadcast to `audience` ("all" or "away:14") would reach now. */
export async function pushAudienceAction(audience: unknown): Promise<ActionResult<{ members: number }>> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  const a = parseAudience(audience);
  if (!a) return { ok: false, error: g.e.generic.invalid };
  return { ok: true, data: { members: await audienceSize(a) } };
}

export async function sendBroadcastAction(input: unknown): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  if (!pushConfig()) return { ok: false, error: g.e.admin.pushNotReady };
  if (!limitLocal(`push-broadcast:${g.viewer.id}`, 3, 10 * 60_000).ok) return { ok: false, error: g.e.generic.tooFast };
  const b = cleanBroadcast(typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {});
  if (!b.ok) return { ok: false, error: b.error === "text" ? g.e.admin.pushTextRequired : g.e.generic.invalid };
  await createBroadcast({ id: g.viewer.id, ip: g.ip }, b);
  return done(g.e.admin.pushQueued);
}

export async function cancelBroadcastAction(id: number): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id) || !(await cancelBroadcast(id, { id: g.viewer.id, ip: g.ip }))) return { ok: false, error: g.e.wallet.alreadyProcessed };
  return done(g.e.admin.pushCancelled);
}

export async function archiveBankAccountAction(id: number): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.bankNotFound };
  const r = await archiveBankAccount(id, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.bankArchived) : { ok: false, error: bankMessage(g.e, r.error) };
}

export async function adjustBankAccountAction(id: number, amountBaht: number, reason: string): Promise<ActionResult> {
  const g = await gate("banks.adjust");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.bankNotFound };
  const why = reasonOf(reason);
  if (why.length < 3) return { ok: false, error: g.e.admin.reasonRequired };
  const amount = Math.round(Number(amountBaht) * 100);
  const r = await adjustBankAccount(id, amount, why, { id: g.viewer.id, ip: g.ip });
  return r.ok
    ? done(fmt(g.e.admin.bankAdjusted, { amount: `${amount > 0 ? "+" : ""}${formatBaht(amount)}` }))
    : { ok: false, error: bankMessage(g.e, r.error) };
}

/* ---------- staff alerts ---------- */

/**
 * What the back office's alert poller asks every 15 seconds: requests waiting for staff and the agent's
 * credit. The poller is only mounted for staff who can open the finance page.
 */
/** What the header watches: requests waiting for staff, and the agent's credit (one shared reading, not a pussy888 call per tab). */
export async function staffAlertsAction(): Promise<{ ok: true; deposits: number; withdrawals: number; agent: AgentView } | { ok: false }> {
  const g = await gate("finance.view");
  if ("refusal" in g) return { ok: false };
  const counts = await pendingCounts();
  return { ok: true, deposits: counts.deposits, withdrawals: counts.withdrawals, agent: await agentView(counts.depositSum) };
}

/* ---------- bank list ---------- */

const bankListMessage = (e: Dict["errors"], error: BankListError) => (error === "lastOne" ? e.admin.bankListLastOne : e.admin.bankListUnknown);

/** Let members pick this bank when they link their account (or stop offering it). */
export async function setBankOnAction(code: string, on: boolean): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  const r = await switchBank(String(code ?? ""), on === true, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.bankListSaved) : { ok: false, error: bankListMessage(g.e, r.error) };
}

export async function moveBankAction(code: string, dir: -1 | 1): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  const r = await moveBank(String(code ?? ""), dir === -1 ? -1 : 1, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.bankListSaved) : { ok: false, error: bankListMessage(g.e, r.error) };
}

/* ---------- home-page ticker ---------- */

export async function saveTickerAction(input: unknown): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  const r = await saveTicker(input, { id: g.viewer.id, ip: g.ip });
  if (r.ok) return done(g.e.admin.tickerSaved);
  return { ok: false, error: fmt(r.error === "noteEmpty" ? g.e.admin.tickerNoteEmpty : g.e.admin.tickerNoteRange, { n: r.note }) };
}

/* ---------- payment gateways ---------- */

const gatewayMessage = (e: Dict["errors"], error: GatewaySaveError): string =>
  ({
    provider: e.admin.gatewayProvider,
    name: e.admin.gatewayName,
    mode: e.admin.gatewayMode,
    key: e.admin.gatewayKey,
    keyMode: e.admin.gatewayKeyMode,
    secret: e.admin.gatewaySecret,
    token: e.admin.gatewayToken,
    testers: e.admin.gatewayTesters,
    limits: e.admin.gatewayLimits,
    notFound: e.admin.gatewayNotFound,
    tokenTaken: e.admin.gatewayTokenTaken,
    noSecretKey: e.admin.gatewayNoSecretKey,
  })[error];

/** The form's fields as the service expects them; anything missing or of the wrong type becomes blank. */
function gatewayInput(raw: unknown): GatewayInput {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (k: string, max: number) => (typeof r[k] === "string" ? (r[k] as string).slice(0, max) : "");
  const num = (k: string) => (typeof r[k] === "number" ? (r[k] as number) : Number.NaN);
  return {
    provider: text("provider", 40),
    name: text("name", 100),
    mode: text("mode", 20),
    apiKey: text("apiKey", 400),
    apiSecret: text("apiSecret", 400),
    token: text("token", 100),
    testers: text("testers", 2000),
    minBaht: num("minBaht"),
    maxBaht: num("maxBaht"),
    active: r.active === true,
    sort: num("sort"),
  };
}

export async function saveGatewayAction(id: number | null, input: GatewayInput): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isId(id)) return { ok: false, error: g.e.admin.gatewayNotFound };
  const r = await saveGateway(id, gatewayInput(input), { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.gatewaySaved) : { ok: false, error: gatewayMessage(g.e, r.error) };
}

export async function renewGatewayTokenAction(id: number): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.gatewayNotFound };
  const r = await renewGatewayToken(id, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.gatewayTokenRenewed) : { ok: false, error: g.e.admin.gatewayNotFound };
}

export async function archiveGatewayAction(id: number): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.gatewayNotFound };
  const r = await archiveGateway(id, { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.gatewayArchived) : { ok: false, error: g.e.admin.gatewayNotFound };
}

/** Upload a logo for a gateway (null: back to the provider's own). Members see it on the deposit tab. */
export async function setGatewayLogoAction(id: number, formData: FormData | null): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.gatewayNotFound };
  let logo: string | null = null;
  if (formData) {
    const file = formData.get("logo");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: g.e.upload.empty };
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `gateway-${id}`, { kind: "banner", ownerId: g.viewer.id, profile: "gatewayLogo" });
    if (!saved.ok) return { ok: false, error: saved.error };
    logo = saved.name;
  }
  const r = await setGatewayLogo(id, logo, { id: g.viewer.id, ip: g.ip });
  if (!r.ok) {
    if (logo) await removeImage(logo);
    return { ok: false, error: g.e.admin.gatewayNotFound };
  }
  return done(logo ? g.e.admin.gatewayLogoSaved : g.e.admin.gatewayLogoRemoved);
}

/** Try the stored keys against the gateway (no money moves); the page shows the answer afterwards too. */
export async function checkGatewayAction(id: number): Promise<ActionResult> {
  const g = await gate("banks.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.gatewayNotFound };
  if (!limitLocal(`gateway-check:${g.viewer.id}`, 10, 60_000).ok) return { ok: false, error: g.e.generic.tooFast };
  const r = await checkGateway(id);
  refresh();
  if (r.ok) return { ok: true, message: fmt(g.e.admin.gatewayCheckOk, { org: r.org || "-" }) };
  if (r.code === "notFound") return { ok: false, error: g.e.admin.gatewayNotFound };
  if (r.code === "noKeys") return { ok: false, error: g.e.admin.gatewayNoKeys };
  return { ok: false, error: fmt(g.e.admin.gatewayCheckFail, { error: r.message ? `${r.code}: ${r.message}` : r.code }) };
}

/* ---------- finance ---------- */

/**
 * After money reached a member's website wallet: move it on into their pussy888 account. The message
 * says what happened; anything not moved now is retried by the scheduler's sweep.
 */
async function intoGame(userId: number, e: Dict["errors"], g: { viewer: Employee; ip: string | null }, reason: "deposit" | "refund" | "adjust", ref?: string): Promise<string> {
  if (!pussy888Ready()) return e.game.notConfigured;
  const account = await ensureGameAccount(userId);
  if (!account.ok) return e.game.noAccountYet;
  let outcome: PushOutcome;
  try {
    outcome = await pushToGame(userId, { reason, actorId: g.viewer.id, ip: g.ip, ref });
  } catch (error) {
    console.error("[game] push failed", error);
    return e.game.pushLater;
  }
  if (outcome.status === "done") return fmt(e.game.pushed, { amount: formatBaht(outcome.amount) });
  if (outcome.status === "none") return "";
  if (outcome.status === "failed") return fmt(e.game.pushRefused, { reason: outcome.message || outcome.reason });
  return e.game.pushLater;
}

const withGame = (message: string, game: string) => (game ? `${message} ${game}` : message);

/** Refusal text when the pussy888 agent cannot cover `need` going into a member's game, else null. */
async function agentShort(need: number, e: Dict["errors"]): Promise<string | null> {
  const cover = await agentCovers(need);
  if (cover.ok) return null;
  return cover.reason === "short" ? fmt(e.admin.agentCreditShort, { left: formatBaht(cover.left), need: formatBaht(need) }) : e.admin.agentCreditUnknown;
}

export async function reviewDepositAction(id: number, approve: boolean, note = ""): Promise<ActionResult> {
  const g = await gate("finance.deposit");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.itemNotFound };
  if (approve) {
    // The deposit and its promotion bonus go into the game from the agent's credit: check it first.
    const d = await q1<{ amount: number; promotion_id: number | null }>("SELECT amount, promotion_id FROM deposits WHERE id = ?", id);
    if (d) {
      const p = d.promotion_id ? await q1<{ bonus_percent: number; max_bonus: number }>("SELECT bonus_percent, max_bonus FROM promotions WHERE id = ?", d.promotion_id) : null;
      const raw = p ? Math.floor((Number(d.amount) * Number(p.bonus_percent)) / 100) : 0;
      const bonus = p && Number(p.max_bonus) > 0 ? Math.min(raw, Number(p.max_bonus)) : raw;
      const short = await agentShort(Number(d.amount) + bonus, g.e);
      if (short) return { ok: false, error: short };
    }
  }
  const r = approve ? await approveDeposit(id, g.viewer.id, Date.now(), g.ip) : await rejectDeposit(id, g.viewer.id, String(note ?? ""), Date.now(), g.ip);
  if (!r.ok) return { ok: false, error: r.error };
  if (!approve) return done(g.e.admin.depositRejected);
  const owner = await q1<{ user_id: number }>("SELECT user_id FROM deposits WHERE id = ?", id);
  const game = owner ? await intoGame(owner.user_id, g.e, g, "deposit", `DP${String(id).padStart(6, "0")}`) : "";
  return done(withGame(g.e.admin.depositApproved, game));
}

/** Send a pending withdrawal to a payment gateway, which pays the member's account. */
export async function sendWithdrawalToGatewayAction(id: number, gatewayId: number): Promise<ActionResult> {
  const g = await gate("finance.withdraw");
  if ("refusal" in g) return g.refusal;
  if (!isId(id) || !isId(gatewayId)) return { ok: false, error: g.e.admin.itemNotFound };
  const r = await sendWithdrawalToGateway(id, gatewayId, { id: g.viewer.id, ip: g.ip });
  if (r.ok) return done(r.state === "sent" ? g.e.admin.payoutSent : g.e.admin.payoutUnknown);
  if (r.error === "rejected") return { ok: false, error: fmt(g.e.admin.payoutRejected, { error: r.message ? `${r.code}: ${r.message}` : r.code }) };
  return { ok: false, error: { notFound: g.e.admin.itemNotFound, busy: g.e.admin.payoutInFlight, noGateway: g.e.admin.payoutNoGateway }[r.error] };
}

/**
 * Staff paid a withdrawal themselves: from which website account, the bank's reference number, and the
 * slip. Recorded with who and from which address; nothing of it can be edited afterwards.
 */
export async function payWithdrawalByHandAction(id: number, formData: FormData): Promise<ActionResult> {
  const g = await gate("finance.withdraw");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.itemNotFound };
  const from = Number(formData.get("paidFrom"));
  const paidFromId = isId(from) ? from : null;
  const transferRef = String(formData.get("transferRef") ?? "").slice(0, 100);
  const file = formData.get("slip");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: g.e.admin.withdrawSlipRequired };
  const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `wd-${id}`, { kind: "slip", ownerId: g.viewer.id, profile: "slip" });
  if (!saved.ok) return { ok: false, error: saved.error };
  const r = await approveWithdrawal(id, g.viewer.id, Date.now(), g.ip, paidFromId, { slip: saved.name, transferRef });
  if (!r.ok) {
    await removeImage(saved.name);
    return { ok: false, error: r.error };
  }
  return done(g.e.admin.withdrawPaid);
}

export async function reviewWithdrawalAction(id: number, approve: boolean, note = "", paidFromId: number | null = null): Promise<ActionResult> {
  const g = await gate("finance.withdraw");
  if ("refusal" in g) return g.refusal;
  if (!isId(id) || (paidFromId !== null && !isId(paidFromId))) return { ok: false, error: g.e.admin.itemNotFound };
  const r = approve
    ? await approveWithdrawal(id, g.viewer.id, Date.now(), g.ip, paidFromId)
    : await rejectWithdrawal(id, g.viewer.id, String(note ?? ""), Date.now(), g.ip);
  if (!r.ok) return { ok: false, error: r.error };
  if (approve) return done(g.e.admin.withdrawPaid);
  // The refund landed in the website wallet: it goes back into the game.
  const owner = await q1<{ user_id: number }>("SELECT user_id FROM withdrawals WHERE id = ?", id);
  const game = owner ? await intoGame(owner.user_id, g.e, g, "refund", `WD${String(id).padStart(6, "0")}`) : "";
  return done(withGame(g.e.admin.withdrawRejected, game));
}

/* ---------- promotions and vouchers ---------- */

const promoSchema = z.object({
  title: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(2).max(200),
  details: z.string().trim().max(500),
  bonusPercent: z.number().int().min(0).max(200),
  maxBonus: z.number().min(0).max(1_000_000),
  minDeposit: z.number().min(0).max(1_000_000),
  turnoverX: z.number().int().min(0).max(50),
  oncePerUser: z.boolean(),
  /** only for members who haven't deposited in this many days; 0 for everyone */
  awayDays: z.number().int().min(0).max(365).default(0),
  active: z.boolean(),
  i18n: z.unknown().optional(),
});

const contentChanged = () => invalidate("content:");

export async function savePromotionAction(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  const p = promoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: g.e.generic.invalid };
  const v = p.data;
  const translations = json.str(cleanContentI18n(v.i18n, { title: 80, summary: 200, details: 500 }));
  const values = [
    v.title,
    v.summary,
    v.details,
    v.bonusPercent,
    Math.round(v.maxBonus * 100),
    Math.round(v.minDeposit * 100),
    v.turnoverX,
    v.oncePerUser ? 1 : 0,
    v.awayDays,
    v.active ? 1 : 0,
    translations,
  ] as const;
  let promoId = id;
  if (id === null) {
    promoId = (
      await run(
        "INSERT INTO promotions (title, summary, details, bonus_percent, max_bonus, min_deposit, turnover_x, once_per_user, away_days, active, i18n, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 99, ?)",
        ...values,
        Date.now(),
      )
    ).lastId;
  } else {
    if (!isId(id)) return { ok: false, error: g.e.admin.promoNotFound };
    await run(
      "UPDATE promotions SET title = ?, summary = ?, details = ?, bonus_percent = ?, max_bonus = ?, min_deposit = ?, turnover_x = ?, once_per_user = ?, away_days = ?, active = ?, i18n = ? WHERE id = ?",
      ...values,
      id,
    );
  }
  contentChanged();
  await audit(g.viewer.id, id === null ? "promotion.create" : "promotion.update", `promotion:${promoId}`, v, Date.now(), g.ip);
  refresh();
  return { ok: true, message: g.e.admin.promoSaved, data: { id: promoId! } };
}

/** The promotion's picture (shown on the member site's promotions page), or with `formData` null none. */
export async function setPromotionImageAction(id: number, formData: FormData | null): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.promoNotFound };
  const old = await q1<{ image: string | null }>("SELECT image FROM promotions WHERE id = ?", id);
  if (!old) return { ok: false, error: g.e.admin.promoNotFound };
  let image: string | null = null;
  if (formData) {
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: g.e.upload.empty };
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `promo-${id}`, { kind: "banner", ownerId: g.viewer.id, profile: "promotion" });
    if (!saved.ok) return { ok: false, error: saved.error };
    image = saved.name;
  }
  await run("UPDATE promotions SET image = ? WHERE id = ?", image, id);
  if (old.image && old.image !== image) await removeImage(old.image);
  contentChanged();
  await audit(g.viewer.id, image ? "promotion.image" : "promotion.image.clear", `promotion:${id}`, undefined, Date.now(), g.ip);
  return done(image ? g.e.admin.promoImageSaved : g.e.admin.promoImageRemoved);
}

export async function createVoucherAction(input: { code: string; value: number; maxUses: number; days: number; note: string }): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  const code = String(input?.code ?? "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9]{4,20}$/.test(code)) return { ok: false, error: g.e.admin.voucherCode };
  if (await q1("SELECT 1 FROM vouchers WHERE code = ?", code)) return { ok: false, error: g.e.admin.voucherTaken };
  const value = Math.round(Number(input.value) * 100);
  const maxUses = Math.round(Number(input.maxUses));
  if (!(value > 0) || value > 100_000_00 || !(maxUses > 0) || maxUses > 1_000_000) return { ok: false, error: g.e.admin.voucherValue };
  const days = Math.round(Number(input.days));
  await run(
    "INSERT INTO vouchers (code, value, max_uses, expires_at, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    code,
    value,
    maxUses,
    days > 0 ? Date.now() + Math.min(days, 3650) * 86_400_000 : null,
    String(input.note ?? "").slice(0, 80) || null,
    g.viewer.id,
    Date.now(),
  );
  await audit(g.viewer.id, "voucher.create", `voucher:${code}`, { value, maxUses, days }, Date.now(), g.ip);
  return done(fmt(g.e.admin.voucherCreated, { code }));
}

export async function toggleVoucherAction(id: number, active: boolean): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.voucherNotFound };
  await run("UPDATE vouchers SET active = ? WHERE id = ?", active ? 1 : 0, id);
  await audit(g.viewer.id, "voucher.toggle", `voucher:${id}`, { active }, Date.now(), g.ip);
  return done(active ? g.e.admin.voucherOn : g.e.admin.voucherOff);
}

/* ---------- site settings and theme ---------- */

/** An http(s) link of at most 300 characters, or "" for anything else. */
function httpsUrl(v: unknown): string {
  const text = String(v ?? "").trim();
  if (!text || text.length > 300) return "";
  try {
    const u = new URL(text);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

export async function saveSettingsAction(input: {
  site: SiteSettings;
  wallet: WalletSettings;
  rewards: RewardSettings;
  points: PointRule;
}): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  const { site, wallet, rewards, points } = input ?? ({} as typeof input);
  if (!site || !wallet || !rewards || !points) return { ok: false, error: g.e.generic.incomplete };
  const nextPoints: PointRule = { enabled: !!points.enabled, every: Number(points.every), points: Number(points.points) };
  if (pointRuleProblem(nextPoints)) return { ok: false, error: g.e.admin.settingsPoints };
  const ints = [
    wallet.depositMin,
    wallet.depositMax,
    wallet.withdrawMin,
    wallet.withdrawMax,
    wallet.withdrawPerDay,
    wallet.depositWindowMin,
    wallet.adjustMin,
    wallet.adjustMax,
    rewards.cashbackBp,
    rewards.aff1Bp,
    rewards.aff2Bp,
  ];
  if (ints.some((n) => !Number.isInteger(n) || n < 0)) return { ok: false, error: g.e.admin.settingsInts };
  if (wallet.depositMin > wallet.depositMax || wallet.withdrawMin > wallet.withdrawMax) return { ok: false, error: g.e.admin.settingsMinMax };
  if (wallet.depositWindowMin < 5 || wallet.depositWindowMin > 180) return { ok: false, error: g.e.admin.settingsWindow };
  if (rewards.cashbackBp > 5000 || rewards.aff1Bp > 1000 || rewards.aff2Bp > 1000) return { ok: false, error: g.e.admin.settingsPercent };
  if (wallet.adjustMin < 1_00 || wallet.adjustMin > wallet.adjustMax || wallet.adjustMax > ADJUST_CEILING)
    return { ok: false, error: g.e.admin.settingsAdjust };
  const current = await getSettings();
  const nextSite: SiteSettings = {
    ...current.site,
    demoMode: !!site.demoMode,
    otpRequired: !!site.otpRequired,
    registrationOpen: !!site.registrationOpen,
    lineId: String(site.lineId ?? "").slice(0, 40),
    phone: String(site.phone ?? "").slice(0, 30),
    announcement: String(site.announcement ?? "").slice(0, 200),
    announcementI18n: Object.fromEntries(
      Object.entries(cleanContentI18n(Object.fromEntries(Object.entries(site.announcementI18n ?? {}).map(([l, text]) => [l, { text }])), { text: 200 })).map(
        ([l, v]) => [l, v?.text ?? ""],
      ),
    ) as SiteSettings["announcementI18n"],
    staffTotpRequired: !!site.staffTotpRequired,
    gameAndroidUrl: httpsUrl(site.gameAndroidUrl),
    gameIosUrl: httpsUrl(site.gameIosUrl),
  };
  if ((site.gameAndroidUrl && !nextSite.gameAndroidUrl) || (site.gameIosUrl && !nextSite.gameIosUrl)) return { ok: false, error: g.e.admin.settingsUrl };
  if (current.install.mode === "production" && nextSite.demoMode) {
    return { ok: false, error: g.e.admin.settingsProduction };
  }
  // Requiring 2-step for everyone while lacking it yourself would shut you out of this very page.
  if (nextSite.staffTotpRequired && !current.site.staffTotpRequired && !g.viewer.totpEnabled) {
    return { ok: false, error: g.e.admin.totpSelfFirst };
  }
  const nextWallet: WalletSettings = {
    ...current.wallet,
    depositMin: wallet.depositMin,
    depositMax: wallet.depositMax,
    withdrawMin: wallet.withdrawMin,
    withdrawMax: wallet.withdrawMax,
    withdrawPerDay: wallet.withdrawPerDay,
    depositWindowMin: wallet.depositWindowMin,
    depositAutoApprove: current.install.mode === "production" ? false : !!wallet.depositAutoApprove,
    slipRequired: !!wallet.slipRequired,
    adjustMin: wallet.adjustMin,
    adjustMax: wallet.adjustMax,
  };
  const nextRewards: RewardSettings = { cashbackBp: rewards.cashbackBp, aff1Bp: rewards.aff1Bp, aff2Bp: rewards.aff2Bp };
  await tx(async () => {
    await setSetting("site", nextSite);
    await setSetting("wallet", nextWallet);
    await setSetting("rewards", nextRewards);
    await setSetting("points", nextPoints);
    await audit(
      g.viewer.id,
      "settings.site",
      "site",
      changes(
        flat({ site: current.site, wallet: current.wallet, rewards: current.rewards, points: current.points }),
        flat({ site: nextSite, wallet: nextWallet, rewards: nextRewards, points: nextPoints }),
      ),
      Date.now(),
      g.ip,
    );
  });
  return done(g.e.admin.settingsSaved);
}

export async function saveThemeAction(themeId: string): Promise<ActionResult> {
  const g = await gate("theme.manage");
  if ("refusal" in g) return g.refusal;
  if (!isThemeId(themeId)) return { ok: false, error: g.e.admin.themeNotFound };
  await setSetting("theme", { id: themeId });
  await audit(g.viewer.id, "settings.theme", "theme", { id: themeId }, Date.now(), g.ip);
  updateTag("theme");
  return done(g.e.admin.themeSaved);
}

/* ---------- site name, meta text and images ---------- */

const SLOT_PROFILE = { logo: "logo", adminLogo: "logo", icon: "icon", share: "share" } as const;

/** One audit line for a branding change; a removed text shows as null. */
async function auditBranding(actorId: number, ip: string | null, before: object, after: object) {
  const b = flat(before as Record<string, unknown>);
  const a = flat(after as Record<string, unknown>);
  for (const k of Object.keys(b)) if (!(k in a)) a[k] = null;
  const diff = changes(b, a);
  // The home page's text runs to thousands of characters: kept by its beginning.
  const short = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, auditText(v)]));
  await audit(actorId, "settings.branding", "branding", { before: short(diff.before), after: short(diff.after) }, Date.now(), ip);
}

export async function saveBrandingAction(input: BrandText): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  if (!input) return { ok: false, error: g.e.generic.incomplete };
  const { before, after } = await updateBranding(cleanBrandText(input));
  await auditBranding(g.viewer.id, g.ip, before, after);
  updateTag("branding");
  return done(g.e.admin.brandingSaved);
}

/** Upload one image, or with `formData` null go back to the built-in one. Old files are kept: cached pages still point at them. */
export async function setBrandImageAction(slot: BrandSlot, formData: FormData | null): Promise<ActionResult> {
  const g = await gate("settings.manage");
  if ("refusal" in g) return g.refusal;
  if (!isBrandSlot(slot)) return { ok: false, error: g.e.generic.invalid };
  let name: string | null = null;
  let message = g.e.admin.brandingImageReset;
  if (formData) {
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: g.e.upload.empty };
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `brand-${slot.toLowerCase()}`, {
      ownerId: g.viewer.id,
      profile: SLOT_PROFILE[slot],
    });
    if (!saved.ok) return { ok: false, error: saved.error };
    name = saved.name;
    message = fmt(g.e.admin.brandingImageSaved, { width: saved.width, height: saved.height, kb: Math.max(1, Math.round(saved.size / 1024)) });
  }
  const { before, after } = await updateBranding({ [slot]: name });
  await auditBranding(g.viewer.id, g.ip, before, after);
  updateTag("branding");
  return done(message);
}

/* ---------- home slider banners ---------- */

export async function saveBannerAction(id: number | null, formData: FormData): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isId(id)) return { ok: false, error: g.e.banners.notFound };
  const text = (k: string) => String(formData.get(k) ?? "");
  const r = await saveBanner(
    id,
    {
      tag: text("tag"),
      title: text("title"),
      subtitle: text("subtitle"),
      ctaLabel: text("ctaLabel"),
      ctaHref: text("ctaHref"),
      art: text("art"),
      tone: text("tone"),
      showText: formData.get("showText") === "on",
      active: formData.get("active") === "on",
      i18n: (() => {
        try {
          return JSON.parse(text("i18n") || "{}");
        } catch {
          return {};
        }
      })(),
    },
    g.viewer.id,
  );
  if (!r.ok) return { ok: false, error: r.error };
  const file = formData.get("image");
  if (file instanceof File && file.size > 0) {
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `banner-${r.id}`, { kind: "banner", ownerId: g.viewer.id });
    if (!saved.ok) return { ok: false, error: fmt(g.e.admin.bannerImageFailed, { error: saved.error }) };
    await setBannerImage(r.id, saved.name, g.viewer.id);
  } else if (formData.get("removeImage") === "on") {
    await setBannerImage(r.id, null, g.viewer.id);
  }
  return done(id === null ? g.e.admin.bannerAdded : g.e.admin.bannerSaved);
}

export async function moveBannerAction(id: number, dir: -1 | 1): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.banners.notFound };
  await moveBanner(id, dir === -1 ? -1 : 1, g.viewer.id);
  return done(g.e.admin.bannerMoved);
}

/* ---------- the member site's game lobby ---------- */

/** Add or edit a lobby game; a new one needs its cover. Words and cover come in one form. */
export async function saveLobbyGameAction(id: number | null, formData: FormData): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isId(id)) return { ok: false, error: g.e.lobby.notFound };
  const text = (k: string) => String(formData.get(k) ?? "");
  const input = {
    name: text("name"),
    category: text("category"),
    blurb: text("blurb"),
    active: formData.get("active") === "on",
    i18n: (() => {
      try {
        return JSON.parse(text("i18n") || "{}");
      } catch {
        return {};
      }
    })(),
  };
  const problem = lobbyGameProblem(input);
  if (problem) return { ok: false, error: g.e.lobby[problem] };
  const file = formData.get("image");
  let image: string | null = null;
  if (file instanceof File && file.size > 0) {
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), `game-${id ?? "new"}`, { kind: "banner", ownerId: g.viewer.id, profile: "gameCover" });
    if (!saved.ok) return { ok: false, error: saved.error };
    image = saved.name;
  }
  const r = await saveLobbyGame(id, input, image, g.viewer.id);
  if (!r.ok) {
    if (image) await removeImage(image);
    return { ok: false, error: r.error };
  }
  if (id !== null && image) await setLobbyGameImage(id, image, g.viewer.id);
  return done(id === null ? g.e.admin.lobbyAdded : g.e.admin.lobbySaved);
}

export async function moveLobbyGameAction(id: number, dir: -1 | 1): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.lobby.notFound };
  await moveLobbyGame(id, dir === -1 ? -1 : 1, g.viewer.id);
  return done(g.e.admin.lobbyMoved);
}

export async function deleteLobbyGameAction(id: number): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.lobby.notFound };
  if (!(await deleteLobbyGame(id, g.viewer.id))) return { ok: false, error: g.e.lobby.notFound };
  return done(g.e.admin.lobbyDeleted);
}

export async function deleteBannerAction(id: number): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.banners.notFound };
  await deleteBanner(id, g.viewer.id);
  return done(g.e.admin.bannerDeleted);
}

/* ---------- the popup members see when they sign in ---------- */

const isSlideId = (v: unknown): v is string => typeof v === "string" && SLIDE_ID.test(v);
const popupError = (e: Dict["errors"], error: PopupError) => fmt(e.popup[error], { max: POPUP_SLIDES_MAX });

/** The announcement form's words, link and switch as the service reads them. */
function popupForm(formData: FormData) {
  const text = (k: string) => String(formData.get(k) ?? "");
  let i18n: unknown = {};
  try {
    i18n = JSON.parse(text("i18n") || "{}");
  } catch {
    i18n = {};
  }
  return { title: text("title"), body: text("body"), cta: text("cta"), href: text("href"), on: formData.get("on") === "on", i18n };
}

/** Add an announcement (id null) or change one: words, link, switch and picture come in one form. */
export async function savePopupSlideAction(id: string | null, formData: FormData): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isSlideId(id)) return { ok: false, error: g.e.popup.notFound };
  const input = popupForm(formData);
  // A form refused for its link uploads nothing.
  const form = cleanSlideFields(input);
  if (!form.ok) return { ok: false, error: popupError(g.e, form.error) };
  let image: SlideImage = formData.get("removeImage") === "on" ? "remove" : null;
  const file = formData.get("image");
  if (file instanceof File && file.size > 0) {
    const saved = await saveImage(new Uint8Array(await file.arrayBuffer()), "popup", { kind: "banner", ownerId: g.viewer.id, profile: "popup" });
    if (!saved.ok) return { ok: false, error: fmt(g.e.admin.popupImageFailed, { error: saved.error }) };
    image = { name: saved.name, width: saved.width, height: saved.height };
  }
  // A picture uploaded for an announcement that is then refused (or fails to save) is deleted again.
  const uploaded = image && image !== "remove" ? image.name : null;
  const r = await saveSlide(id, input, image, { id: g.viewer.id, ip: g.ip }).catch(async (error: unknown) => {
    if (uploaded) await removeImage(uploaded);
    throw error;
  });
  if (!r.ok) {
    if (uploaded) await removeImage(uploaded);
    return { ok: false, error: popupError(g.e, r.error) };
  }
  return done(id === null ? g.e.admin.popupAdded : g.e.admin.popupSaved);
}

export async function setPopupSlideOnAction(id: string, on: boolean): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isSlideId(id)) return { ok: false, error: g.e.popup.notFound };
  const r = await setSlideOn(id, on === true, { id: g.viewer.id, ip: g.ip });
  if (!r.ok) return { ok: false, error: popupError(g.e, r.error) };
  return done(on === true ? g.e.admin.popupShown : g.e.admin.popupHidden);
}

export async function movePopupSlideAction(id: string, dir: -1 | 1): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isSlideId(id)) return { ok: false, error: g.e.popup.notFound };
  const r = await moveSlide(id, dir === -1 ? -1 : 1, { id: g.viewer.id, ip: g.ip });
  if (!r.ok) return { ok: false, error: popupError(g.e, r.error) };
  return done(g.e.admin.popupMoved);
}

export async function deletePopupSlideAction(id: string): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  if (!isSlideId(id)) return { ok: false, error: g.e.popup.notFound };
  const r = await deleteSlide(id, { id: g.viewer.id, ip: g.ip });
  if (!r.ok) return { ok: false, error: popupError(g.e, r.error) };
  return done(g.e.admin.popupDeleted);
}

/** The switch for the whole popup. */
export async function setPopupEnabledAction(enabled: boolean): Promise<ActionResult> {
  const g = await gate("content.manage");
  if ("refusal" in g) return g.refusal;
  await setPopupEnabled(enabled === true, { id: g.viewer.id, ip: g.ip });
  return done(enabled === true ? g.e.admin.popupOn : g.e.admin.popupOff);
}

/* ---------- staff and roles ---------- */

export async function createStaffAction(input: { username: string; name: string; password: string; roleId: number; avatar?: string | null }): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  const r = await createStaff(
    { username: String(input?.username ?? ""), name: String(input?.name ?? ""), password: String(input?.password ?? ""), roleId: Number(input?.roleId), avatar: avatarOf(input?.avatar) },
    g.viewer,
  );
  return r.ok ? done(g.e.admin.staffAdded) : { ok: false, error: r.error };
}

export async function updateStaffAction(
  id: number,
  input: { name: string; roleId: number; status: "active" | "suspended"; avatar?: string | null },
): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id) || !isId(input?.roleId) || (input.status !== "active" && input.status !== "suspended")) return { ok: false, error: g.e.generic.invalid };
  const { avatar } = input;
  if (avatar !== undefined && avatar !== null && !isAvatar(avatar)) return { ok: false, error: g.e.generic.invalid };
  const r = await updateStaff(id, { name: String(input.name ?? ""), roleId: input.roleId, status: input.status, avatar }, g.viewer);
  return r.ok ? done(g.e.admin.staffSaved) : { ok: false, error: r.error };
}

export async function deleteStaffAction(id: number): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.staffNotFound };
  const r = await deleteStaff(id, g.viewer);
  return r.ok ? done(g.e.admin.staffDeleted) : { ok: false, error: r.error };
}

export async function resetStaffPasswordAction(id: number, password: string): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.staffNotFound };
  const r = await resetStaffPassword(id, String(password ?? ""), g.viewer);
  return r.ok ? done(g.e.admin.staffPasswordReset) : { ok: false, error: r.error };
}

export async function resetStaffTotpAction(id: number): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.staffNotFound };
  const r = await resetStaffTotp(id, g.viewer);
  return r.ok ? done(g.e.admin.staffTotpReset) : { ok: false, error: r.error };
}

export async function saveRoleAction(id: number | null, input: { name: string; description: string; permissions: string[] }): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (id !== null && !isId(id)) return { ok: false, error: g.e.admin.roleNotFound };
  const r = await saveRole(
    id,
    { name: String(input?.name ?? ""), description: String(input?.description ?? ""), permissions: Array.isArray(input?.permissions) ? input.permissions : [] },
    g.viewer,
  );
  return r.ok ? done(g.e.admin.roleSaved) : { ok: false, error: r.error };
}

export async function deleteRoleAction(id: number): Promise<ActionResult> {
  const g = await gate("staff.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.roleNotFound };
  const r = await deleteRole(id, g.viewer);
  return r.ok ? done(g.e.admin.roleDeleted) : { ok: false, error: r.error };
}

/* ---------- member blocklist ---------- */

function blockMessage(e: Dict["errors"], error: BlockError): string {
  const m: Record<BlockError, string> = {
    bank: e.admin.blockBank,
    phone: e.admin.blockPhone,
    name: e.admin.blockName,
    reason: e.admin.reasonRequired,
    exists: e.admin.blockExists,
    notReady: e.admin.blockNotReady,
    notFound: e.admin.blockNotFound,
    nothing: e.admin.blockPickOne,
  };
  return m[error];
}

/** Block a bank account (one bank or any), a phone, or a first name and surname. Needs members.block. */
export async function addBlockAction(
  input: { kind: string; bankCode?: string | null; value?: string; first?: string; last?: string },
  reason: string,
): Promise<ActionResult> {
  const g = await gate("members.block");
  if ("refusal" in g) return g.refusal;
  if (!isBlockKind(input?.kind)) return { ok: false, error: g.e.generic.invalid };
  const bankCode = input.bankCode ? String(input.bankCode) : null;
  if (bankCode && !BANKS.some((b) => b.code === bankCode)) return { ok: false, error: g.e.admin.bankInvalid };
  const r = await addBlock(
    {
      kind: input.kind,
      bankCode,
      value: String(input.value ?? "").slice(0, 40),
      first: String(input.first ?? "").slice(0, 80),
      last: String(input.last ?? "").slice(0, 80),
    },
    String(reason ?? ""),
    { id: g.viewer.id, ip: g.ip },
  );
  return r.ok ? done(fmt(g.e.admin.blockAdded, { n: r.members })) : { ok: false, error: blockMessage(g.e, r.error) };
}

/** Lift a block, with a reason. Needs members.block. */
export async function removeBlockAction(id: number, reason: string): Promise<ActionResult> {
  const g = await gate("members.block");
  if ("refusal" in g) return g.refusal;
  if (!isId(id)) return { ok: false, error: g.e.admin.blockNotFound };
  const r = await removeBlock(id, String(reason ?? ""), { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.blockRemoved) : { ok: false, error: blockMessage(g.e, r.error) };
}

/** Lift the blocks staff picked on a member's page, with one reason. Needs members.block. */
export async function removeBlocksAction(ids: number[], reason: string): Promise<ActionResult> {
  const g = await gate("members.block");
  if ("refusal" in g) return g.refusal;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50 || !ids.every(isId)) return { ok: false, error: g.e.admin.blockNotFound };
  const r = await removeBlocks(ids, String(reason ?? ""), { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(g.e.admin.blockRemoved) : { ok: false, error: blockMessage(g.e, r.error) };
}

/** Block a member by their own account, phone, and/or name (from the member page). Needs members.block. */
export async function blockMemberAction(userId: number, parts: string[], reason: string): Promise<ActionResult> {
  const g = await gate("members.block");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const kinds = (Array.isArray(parts) ? parts : []).filter(isBlockKind);
  const r = await blockMember(userId, kinds, String(reason ?? ""), { id: g.viewer.id, ip: g.ip });
  return r.ok ? done(fmt(g.e.admin.memberBlocked, { n: r.created })) : { ok: false, error: blockMessage(g.e, r.error) };
}

/* ---------- point activities ---------- */

/** One activity's settings. Needs promotions.manage; every change is audited. */
export async function saveActivityAction(kind: ActivityKind, input: ActivitySettings[ActivityKind]): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  const next = readActivity(kind, input);
  if (!next) return { ok: false, error: g.e.generic.incomplete };
  const a = g.e.activities;
  const messages: Record<ActivityKind, Record<string, string>> = {
    wheel: { cost: a.badCost, limit: a.badLimit, prizes: a.badPrizes, chances: a.badChances, turnover: a.badTurnover, budget: a.badBudget },
    checkin: { rewards: a.badCheckinPoints, days: a.badCheckinDays, deposit: a.badCheckinDeposit },
    shop: {
      items: a.badShopItems,
      ids: a.badShopItems,
      empty: a.badShopEmpty,
      turnover: a.badTurnover,
      budget: a.badBudget,
      limit: a.badShopLimit,
      days: a.badCheckinDays,
      deposit: a.badCheckinDeposit,
    },
    levels: {
      tiers: a.badLevelTiers,
      names: a.badLevelNames,
      order: a.badLevelOrder,
      cashback: a.badLevelCashback,
      withdraw: a.badLevelWithdraw,
      bonus: a.badLevelBonus,
      turnover: a.badTurnover,
    },
    missions: { items: a.badMissionItems, ids: a.badMissionItems, kinds: a.badMissionItems, targets: a.badMissionTarget, points: a.badMissionPoints, empty: a.badMissionEmpty },
    tournament: { prizes: a.badTournamentPrizes, order: a.badTournamentOrder, minimum: a.badTournamentMinimum, turnover: a.badTurnover },
  };
  const problem = activityProblem(next);
  if (problem) return { ok: false, error: messages[next.kind][problem] };
  const before = await saveActivity(next);
  await audit(
    g.viewer.id,
    "settings.activities",
    "activities",
    changes(flat({ [next.kind]: before }), flat({ [next.kind]: next.value })),
    Date.now(),
    g.ip,
  );
  return done(a.saved);
}

/* ---------- weekly tournament ---------- */

/** Write a finished week's places, ready to pay. Needs promotions.manage. */
export async function settleTournamentAction(weekKey: string): Promise<ActionResult> {
  const g = await gate("promotions.manage");
  if ("refusal" in g) return g.refusal;
  const week = String(weekKey ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return { ok: false, error: g.e.generic.incomplete };
  const tn = g.e.tournament;
  const r = await settleWeek(week, g.viewer.id);
  if (!r.ok) return { ok: false, error: tn[r.error] };
  await audit(g.viewer.id, "tournament.settle", `week:${week}`, { places: r.places }, Date.now(), g.ip);
  return done(fmt(tn.settled, { n: r.places }));
}

/** Pay one settled place into the member's wallet and on into the game. Needs members.adjust: it moves money. */
export async function payTournamentAction(id: number): Promise<ActionResult> {
  const g = await gate("members.adjust");
  if ("refusal" in g) return g.refusal;
  const r = await payPlace(Number(id), g.viewer.id);
  if (!r.ok) return { ok: false, error: g.e.tournament[r.error] };
  await audit(g.viewer.id, "tournament.pay", `user:${r.userId}`, { week: r.week, place: r.rank, prize: r.prize }, Date.now(), g.ip);
  return done(g.e.tournament.paid);
}

/** Decide not to pay a settled place, with the reason. Needs members.adjust. */
export async function skipTournamentAction(id: number, reason: string): Promise<ActionResult> {
  const g = await gate("members.adjust");
  if ("refusal" in g) return g.refusal;
  const why = String(reason ?? "").trim();
  if (why.length < 3) return { ok: false, error: g.e.tournament.reason };
  if (!(await skipPlace(Number(id), g.viewer.id, why))) return { ok: false, error: g.e.tournament.gone };
  await audit(g.viewer.id, "tournament.skip", `result:${Number(id)}`, { reason: why }, Date.now(), g.ip);
  return done(g.e.tournament.skipped);
}

/* ---------- pussy888 game accounts ---------- */

/** Make the member's pussy888 account now (members get one when they register on the member site). */
export async function createGameAccountAction(userId: number): Promise<ActionResult> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  if (!pussy888Ready()) return { ok: false, error: g.e.game.notConfigured };
  const r = await ensureGameAccount(userId);
  if (!r.ok) return { ok: false, error: r.error === "member" ? g.e.admin.memberNotFound : r.error === "busy" ? g.e.generic.tooFast : fmt(g.e.game.apiError, { error: r.message ?? "" }) };
  if (r.created) await audit(g.viewer.id, "game.account.create", `user:${userId}`, { username: r.account.username }, Date.now(), g.ip);
  return done(fmt(g.e.game.accountReady, { username: r.account.username }));
}

/** The password the member signs in to the pussy888 app with. Every look is audited. */
export async function revealGamePasswordAction(userId: number): Promise<ActionResult<{ password: string }>> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const password = await gamePasswordOf(userId);
  if (!password) return { ok: false, error: g.e.game.passwordUnreadable };
  await audit(g.viewer.id, "game.password.view", `user:${userId}`, undefined, Date.now(), g.ip);
  return { ok: true, message: "", data: { password } };
}

/** Give the member a new pussy888 password (made up here) and show it once. */
export async function resetGamePasswordAction(userId: number): Promise<ActionResult<{ password: string }>> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  if (!pussy888Ready()) return { ok: false, error: g.e.game.notConfigured };
  const r = await setGamePassword(userId);
  if (!r.ok) return { ok: false, error: r.error === "none" ? g.e.game.noAccount : r.error === "unreadable" ? g.e.game.passwordUnreadable : fmt(g.e.game.apiError, { error: r.message ?? "" }) };
  await audit(g.viewer.id, "game.password.reset", `user:${userId}`, undefined, Date.now(), g.ip);
  refresh();
  return { ok: true, message: g.e.game.passwordReset, data: { password: r.password } };
}

/** Lock or unlock the member's pussy888 account (the member site account is not touched). */
export async function setGameAccountEnabledAction(userId: number, enabled: boolean): Promise<ActionResult> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  if (!pussy888Ready()) return { ok: false, error: g.e.game.notConfigured };
  const r = await setGameAccountEnabled(userId, !!enabled);
  if (!r.ok) return { ok: false, error: r.error === "none" ? g.e.game.noAccount : fmt(g.e.game.apiError, { error: r.message ?? "" }) };
  await audit(g.viewer.id, enabled ? "game.account.unlock" : "game.account.lock", `user:${userId}`, undefined, Date.now(), g.ip);
  return done(enabled ? g.e.game.unlocked : g.e.game.locked);
}

/** Push whatever waits in the member's website wallet into the game now, instead of waiting for the sweep. */
export async function pushGameCreditAction(userId: number): Promise<ActionResult> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!isId(userId)) return { ok: false, error: g.e.admin.memberNotFound };
  const message = await intoGame(userId, g.e, g, "adjust");
  return done(message || g.e.game.nothingToPush);
}

/** Ask pussy888 now about transfers still waiting for an answer (the scheduler does this every few minutes). */
export async function recheckTransfersAction(): Promise<ActionResult> {
  const g = await gate("games.manage");
  if ("refusal" in g) return g.refusal;
  if (!pussy888Ready()) return { ok: false, error: g.e.game.notConfigured };
  if (!limitLocal(`recheck:${g.viewer.id}`, 6, 60_000).ok) return { ok: false, error: g.e.generic.tooFast };
  const settled = await reconcileTransfers(Date.now() + 60 * 60_000);
  await audit(g.viewer.id, "game.recheck", null, { settled }, Date.now(), g.ip);
  return done(fmt(g.e.game.rechecked, { n: settled }));
}

