import "server-only";
import {
  DEFAULT_LOGIN_POPUP,
  POPUP_SLIDES_MAX,
  cleanSlideFields,
  hasContent,
  newSlideId,
  readLoginPopup,
  type LoginPopup,
  type PopupSlide,
} from "@/domain/login-popup";
import { json, q1, run, tx } from "@/server/db";
import { removeImage } from "@/server/uploads";
import { audit, changes } from "./audit";
import { getSettings, setSetting } from "./settings";

/**
 * The popup page: the announcements members see in a popup when they sign in, and the switch for all
 * of them. Kept in `settings` under `loginPopup`; the member site reads it from there.
 */

type Actor = { id: number; ip: string | null };
export type PopupError = "notFound" | "full" | "empty" | "href";
/** A picture just uploaded for an announcement, "remove" to take its picture away, or null to keep it. */
export type SlideImage = { name: string; width: number; height: number } | "remove" | null;

const TARGET = "settings:loginPopup";

export async function getLoginPopup(): Promise<LoginPopup> {
  return readLoginPopup((await getSettings()).loginPopup);
}

type Change<T> = { ok: true; next: LoginPopup; value: T } | { ok: false; error: PopupError };

/**
 * Change the stored popup with its row locked, so two staff saving at once both keep their change.
 * `change` may run more than once (the transaction is retried after a deadlock): it must only compute.
 */
async function update<T>(change: (p: LoginPopup) => Change<T>, now: number) {
  return tx(async () => {
    // Creates the row the first time, and locks it for writing either way (an INSERT IGNORE would take a
    // shared lock, and two staff saving together would deadlock upgrading it).
    await run(
      "INSERT INTO settings (`key`, `value`, updated_at) VALUES ('loginPopup', ?, ?) ON DUPLICATE KEY UPDATE `key` = `key`",
      json.str(DEFAULT_LOGIN_POPUP),
      now,
    );
    const row = await q1<{ value: string }>("SELECT `value` FROM settings WHERE `key` = 'loginPopup' FOR UPDATE");
    const before = readLoginPopup(json.parse<unknown>(row?.value, null));
    const r = change(before);
    if (!r.ok) return r;
    await setSetting("loginPopup", r.next, now);
    return { ok: true as const, before, value: r.value };
  });
}

/** What the audit log keeps of an announcement: its words and link, the picture's name, its switch. */
const logged = (s: PopupSlide | undefined): Record<string, unknown> =>
  s ? { title: s.title, body: s.body, cta: s.cta, href: s.href, image: s.image, on: s.on, i18n: s.i18n } : {};

/**
 * Add an announcement (`id` null, at the end) or change one. Refused when it would show nothing (no
 * picture and no Thai words), when its link isn't a site path or https, or when the popup already
 * holds the most it may. A replaced or removed picture is deleted once the change is saved.
 */
export async function saveSlide(
  id: string | null,
  input: unknown,
  image: SlideImage,
  actor: Actor,
  now = Date.now(),
): Promise<{ ok: true; id: string } | { ok: false; error: PopupError }> {
  const form = cleanSlideFields(input);
  if (!form.ok) return form;
  const r = await update<{ slide: PopupSlide; old: PopupSlide | undefined }>((p) => {
    const i = id === null ? -1 : p.slides.findIndex((s) => s.id === id);
    if (id !== null && i < 0) return { ok: false, error: "notFound" };
    if (id === null && p.slides.length >= POPUP_SLIDES_MAX) return { ok: false, error: "full" };
    const old = i >= 0 ? p.slides[i] : undefined;
    const picture =
      image === "remove"
        ? { image: null, width: 0, height: 0 }
        : image
          ? { image: image.name, width: image.width, height: image.height }
          : { image: old?.image ?? null, width: old?.width ?? 0, height: old?.height ?? 0 };
    const slide: PopupSlide = { id: old?.id ?? newSlideId(now), ...picture, ...form.fields };
    if (!hasContent(slide)) return { ok: false, error: "empty" };
    const slides = old ? p.slides.map((s, j) => (j === i ? slide : s)) : [...p.slides, slide];
    return { ok: true, next: { ...p, slides }, value: { slide, old } };
  }, now);
  if (!r.ok) return r;
  const { slide, old } = r.value;
  await audit(actor.id, old ? "popup.update" : "popup.add", TARGET, { slide: slide.id, ...changes(logged(old), logged(slide)) }, now, actor.ip);
  if (old?.image && old.image !== slide.image) await removeImage(old.image);
  return { ok: true, id: slide.id };
}

/** Show or hide one announcement without opening it. */
export async function setSlideOn(id: string, on: boolean, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: PopupError }> {
  const r = await update<null>((p) => {
    const i = p.slides.findIndex((s) => s.id === id);
    if (i < 0) return { ok: false, error: "notFound" };
    return { ok: true, next: { ...p, slides: p.slides.map((s, j) => (j === i ? { ...s, on } : s)) }, value: null };
  }, now);
  if (!r.ok) return r;
  await audit(actor.id, on ? "popup.show" : "popup.hide", TARGET, { slide: id }, now, actor.ip);
  return { ok: true };
}

/** Swap an announcement with the one above (-1) or below (1); at either end nothing moves. */
export async function moveSlide(id: string, dir: -1 | 1, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: PopupError }> {
  const r = await update<boolean>((p) => {
    const i = p.slides.findIndex((s) => s.id === id);
    if (i < 0) return { ok: false, error: "notFound" };
    const j = i + dir;
    if (j < 0 || j >= p.slides.length) return { ok: true, next: p, value: false };
    const slides = [...p.slides];
    [slides[i], slides[j]] = [slides[j], slides[i]];
    return { ok: true, next: { ...p, slides }, value: true };
  }, now);
  if (!r.ok) return r;
  if (r.value) await audit(actor.id, "popup.move", TARGET, { slide: id, dir }, now, actor.ip);
  return { ok: true };
}

/** Delete an announcement and its picture. */
export async function deleteSlide(id: string, actor: Actor, now = Date.now()): Promise<{ ok: true } | { ok: false; error: PopupError }> {
  const r = await update<PopupSlide>((p) => {
    const old = p.slides.find((s) => s.id === id);
    if (!old) return { ok: false, error: "notFound" };
    return { ok: true, next: { ...p, slides: p.slides.filter((s) => s.id !== id) }, value: old };
  }, now);
  if (!r.ok) return r;
  await audit(actor.id, "popup.delete", TARGET, { slide: id, ...logged(r.value) }, now, actor.ip);
  await removeImage(r.value.image);
  return { ok: true };
}

/** The switch for the whole popup: off hides it from every member, the announcements stay as they are. */
export async function setPopupEnabled(enabled: boolean, actor: Actor, now = Date.now()): Promise<{ ok: true }> {
  const r = await update<null>((p) => ({ ok: true, next: { ...p, enabled }, value: null }), now);
  if (r.ok && r.before.enabled !== enabled) await audit(actor.id, enabled ? "popup.on" : "popup.off", TARGET, changes({ enabled: r.before.enabled }, { enabled }), now, actor.ip);
  return { ok: true };
}
