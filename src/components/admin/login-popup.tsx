"use client";

import { ArrowDown, ArrowUp, ImagePlus, Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { LangTabs } from "@/components/admin/lang-tabs";
import { Button } from "@/components/ui/button";
import { Badge, Card, type BadgeTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { POPUP_LIMITS, POPUP_SLIDES_MAX, liveSlides, slideWords, type LoginPopup, type PopupSlide, type PopupWords } from "@/domain/login-popup";
import { imageSrc } from "@/domain/media-ref";
import { themeColors, type ThemeId } from "@/domain/themes";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { deletePopupSlideAction, movePopupSlideAction, savePopupSlideAction, setPopupEnabledAction, setPopupSlideOnAction } from "@/server/actions/admin";

/** The member site's cream lettering: the same in every theme. */
const CREAM = "oklch(0.96 0.012 80)";
/** Pages on the member site a button can lead to (members are signed in: no sign-up). */
const LINKS = ["/promotions", "/wallet#deposit", "/wallet#withdraw", "/wallet#rewards", "/#games", "/#wheel", "/#checkin", "/#vip", "/#referral"];

/** An announcement as the preview draws it: its picture's address and its words in one language. */
type Shown = { id: string; image: string | null; width: number; height: number; href: string; words: PopupWords };

const shownOf = (s: PopupSlide, lang: string): Shown => ({
  id: s.id,
  image: imageSrc(s.image, 720),
  width: s.width,
  height: s.height,
  href: s.href,
  words: slideWords(s, lang),
});

/**
 * The popup as members see it, drawn with the member site's theme colours: the picture whole, the words,
 * the button, dots between announcements, then "close" and "not again today".
 */
function PopupPreview({ slides, theme, compact, className }: { slides: Shown[]; theme: ThemeId; compact?: boolean; className?: string }) {
  const p = useI18n().t.admin.content.popup;
  const c = themeColors(theme);
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, Math.max(0, slides.length - 1));
  const s = slides[at];
  const button = "grid h-11 w-full place-items-center rounded-[1rem] px-4 text-[0.9375rem] font-semibold";
  return (
    <div className={cn("grid place-items-center rounded-card px-4", compact ? "py-4" : "py-6", className)} style={{ background: `radial-gradient(120% 70% at 50% -20%, ${c.glow}, transparent 70%), ${c.velvet950}` }}>
      {s ? (
        <div
          className={cn("w-full rounded-[1.75rem] px-3 pt-3 pb-4 text-center", compact ? "max-w-[16rem]" : "max-w-[20rem]")}
          style={{ background: `radial-gradient(130% 80% at 50% 0%, ${c.ruby800}, ${c.velvet900} 62%)`, boxShadow: `inset 0 0 0 1.5px ${c.gold600}, 0 1.25rem 3rem oklch(0.05 0.02 18 / 0.7)` }}
        >
          {s.image ? (
            // A picture just chosen is a blob: address; stored ones come from /media or the CDN.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={s.image}
              alt=""
              className={cn("block w-full rounded-[1.125rem] object-contain", compact ? "max-h-[13rem]" : "max-h-[22rem]")}
              style={{ background: c.velvet950, aspectRatio: s.width && s.height ? `${s.width} / ${s.height}` : undefined }}
            />
          ) : (
            <span className="mx-auto mt-2 grid size-14 place-items-center rounded-full" style={{ background: c.velvet850, color: c.gold300, boxShadow: `inset 0 0 0 1px ${c.gold700}` }}>
              <Megaphone className="size-7" aria-hidden="true" />
            </span>
          )}
          {s.words.title && (
            <p className="mt-3 px-1 text-lg leading-snug font-semibold text-balance" style={{ color: CREAM }}>
              {s.words.title}
            </p>
          )}
          {s.words.body && (
            <p className="mt-1.5 px-1 text-sm leading-relaxed whitespace-pre-line" style={{ color: c.mist }}>
              {s.words.body}
            </p>
          )}
          {s.href && (
            <span
              className={cn(button, "mt-3")}
              style={{ color: c.ctaInk, background: `linear-gradient(180deg, ${c.ctaTop}, ${c.ctaMid} 55%, ${c.ctaBottom})`, boxShadow: `inset 0 1px 0 ${c.ctaSheen}, inset 0 -2px 0 ${c.ctaEdge}` }}
            >
              {s.words.cta || p.member.details}
            </span>
          )}
          {slides.length > 1 && (
            <div className="mt-3 flex justify-center gap-1.5">
              {slides.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  aria-label={fmt(p.slideN, { n: i + 1 })}
                  aria-pressed={i === at}
                  onClick={() => setPicked(i)}
                  className="h-2 rounded-full transition-[width]"
                  style={{ width: i === at ? "1.5rem" : "0.5rem", background: i === at ? c.gold400 : c.velvet700 }}
                />
              ))}
            </div>
          )}
          <span
            className={cn(button, "mt-3")}
            style={{ color: c.goldInk, background: `linear-gradient(180deg, ${c.gold300}, ${c.gold400} 50%, ${c.gold500})`, boxShadow: `inset 0 -2px 0 ${c.gold600}` }}
          >
            {p.member.close}
          </span>
          <span className="mt-3 inline-flex items-center gap-2 text-sm" style={{ color: c.mist }}>
            <span className="size-4 rounded-[5px]" style={{ boxShadow: `inset 0 0 0 1.5px ${c.mist}` }} aria-hidden="true" />
            {p.member.notToday}
          </span>
        </div>
      ) : (
        <p className="py-16 text-center text-sm" style={{ color: c.mist }}>
          {p.previewNone}
        </p>
      )}
    </div>
  );
}

/**
 * The popup page: the switch for the whole popup, the announcements in the order members see them
 * (each shown or hidden, moved, edited or deleted), and a preview of what members see now.
 */
export function PopupManager({ popup, theme }: { popup: LoginPopup; theme: ThemeId }) {
  const { t } = useI18n();
  const p = t.admin.content.popup;
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();
  const live = liveSlides(popup);
  const [tone, status]: [BadgeTone, string] = !popup.enabled
    ? ["neutral", p.status.off]
    : live.length === 0
      ? ["warning", p.status.none]
      : ["success", fmt(p.status.live, { n: live.length })];

  const toggle = async (enabled: boolean) => {
    const answer = await ask({ title: enabled ? p.confirmOn : p.confirmOff, note: p.confirmNote, tone: enabled ? "default" : "danger" });
    if (!answer.ok) return;
    start(async () => {
      const r = await setPopupEnabledAction(enabled);
      if (r.ok) toast.success(r.message ?? t.admin.content.done);
      else toast.error(r.error);
    });
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                role="switch"
                checked={popup.enabled}
                disabled={pending}
                onChange={(e) => void toggle(e.target.checked)}
                className="size-5 accent-[var(--color-brand)]"
              />
              <span className="font-semibold">{p.switchLabel}</span>
            </label>
            <Badge tone={tone}>{status}</Badge>
          </div>
          <p className="text-sm text-ink-3">{p.switchHint}</p>
        </Card>

        <Card className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-semibold">{p.listTitle}</h2>
              <p className="mt-1 text-xs text-ink-3">{fmt(p.listHint, { max: POPUP_SLIDES_MAX })}</p>
            </div>
            <SlideEditor slide={null} theme={theme} disabled={popup.slides.length >= POPUP_SLIDES_MAX} />
          </div>
          {popup.slides.length === 0 ? (
            <p className="rounded-control border border-dashed border-line px-3 py-8 text-center text-sm text-ink-3">{p.empty}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {popup.slides.map((s, i) => (
                <SlideRow key={s.id} slide={s} n={i + 1} last={i === popup.slides.length - 1} theme={theme} />
              ))}
            </ol>
          )}
        </Card>
      </div>

      <section aria-label={p.preview} className="flex flex-col gap-2 lg:sticky lg:top-20">
        <p className="text-xs text-ink-3">{p.preview}</p>
        <PopupPreview key={live.map((s) => s.id).join()} slides={popup.enabled ? live.map((s) => shownOf(s, "th")) : []} theme={theme} />
      </section>
    </div>
  );
}

function SlideRow({ slide, n, last, theme }: { slide: PopupSlide; n: number; last: boolean; theme: ThemeId }) {
  const { t } = useI18n();
  const p = t.admin.content.popup;
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();
  const name = fmt(p.slideN, { n });
  const act = (fn: () => ReturnType<typeof deletePopupSlideAction>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? t.admin.content.done);
      else toast.error(r.error);
    });
  const thumb = imageSrc(slide.image, 240);
  return (
    <li className="flex flex-col gap-3 rounded-control border border-line p-3 sm:flex-row sm:items-center">
      <div className={cn("relative grid h-24 w-full shrink-0 place-items-center overflow-hidden rounded-[10px] bg-ink sm:w-20", !slide.on && "opacity-50")}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="absolute inset-0 size-full object-contain" />
        ) : (
          <Megaphone className="size-7 text-gold" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-xs text-ink-3">
          {name}
          {!slide.on && <Badge tone="outline">{p.hidden}</Badge>}
        </p>
        <p className={cn("truncate font-semibold", !slide.on && "text-ink-3")}>{slide.title || (slide.image ? p.pictureOnly : slide.body)}</p>
        {slide.title && slide.body && <p className="line-clamp-2 text-sm text-ink-2">{slide.body}</p>}
        <p className="mt-0.5 truncate text-xs text-ink-3">{slide.href ? fmt(p.leadsTo, { href: slide.href }) : p.noButton}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <label className="mr-1 inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={slide.on}
            disabled={pending}
            onChange={(e) => {
              const on = e.target.checked;
              act(() => setPopupSlideOnAction(slide.id, on));
            }}
            className="size-4 accent-[var(--color-brand)]"
          />
          {p.showToggle}
        </label>
        <Button size="iconSm" variant="ghost" disabled={n === 1 || pending} onClick={() => act(() => movePopupSlideAction(slide.id, -1))} aria-label={`${p.up}: ${name}`}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </Button>
        <Button size="iconSm" variant="ghost" disabled={last || pending} onClick={() => act(() => movePopupSlideAction(slide.id, 1))} aria-label={`${p.down}: ${name}`}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </Button>
        <SlideEditor slide={slide} theme={theme} label={name} />
        <Button
          size="iconSm"
          variant="dangerGhost"
          disabled={pending}
          aria-label={`${p.delete}: ${name}`}
          onClick={async () => {
            const answer = await ask({
              title: p.deleteConfirm,
              tone: "danger",
              details: [[name, slide.title || (slide.image ? p.pictureOnly : slide.body)]],
              confirmLabel: p.delete,
            });
            if (answer.ok) act(() => deletePopupSlideAction(slide.id));
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

type WordKey = keyof PopupWords;
type Draft = Pick<PopupSlide, "title" | "body" | "cta" | "href" | "on" | "i18n"> & { imagePreview: string | null; width: number; height: number };

/** Add an announcement (slide null) or edit one, with a preview in the language being edited. */
function SlideEditor({ slide, theme, label, disabled }: { slide: PopupSlide | null; theme: ThemeId; label?: string; disabled?: boolean }) {
  const { t } = useI18n();
  const ct = t.admin.content;
  const p = ct.popup;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Locale>("th");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const fromProps = (): Draft => ({
    title: slide?.title ?? "",
    body: slide?.body ?? "",
    cta: slide?.cta ?? "",
    href: slide?.href ?? "",
    on: slide?.on ?? true,
    i18n: structuredClone(slide?.i18n ?? {}),
    imagePreview: imageSrc(slide?.image, 720),
    width: slide?.width ?? 0,
    height: slide?.height ?? 0,
  });
  const [d, setD] = useState<Draft>(fromProps);
  const [file, setFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  /** Thai edits the announcement itself; another language edits its translation, the Thai showing through where empty. */
  const own = (k: WordKey) => (lang === "th" ? d[k] : (d.i18n[lang]?.[k] ?? ""));
  const setWord = (k: WordKey, value: string) =>
    setD(lang === "th" ? { ...d, [k]: value } : { ...d, i18n: { ...d.i18n, [lang]: { ...d.i18n[lang], [k]: value } } });
  const words: PopupWords = { title: own("title") || d.title, body: own("body") || d.body, cta: own("cta") || d.cta };
  const preview: Shown = { id: slide?.id ?? "new", image: d.imagePreview, width: file ? 0 : d.width, height: file ? 0 : d.height, href: d.href.trim(), words };

  const openEditor = () => {
    setLang("th");
    setD(fromProps());
    setFile(null);
    setRemoveImage(false);
    setError(null);
    setOpen(true);
  };

  const save = () => {
    if (!d.imagePreview && !d.title.trim() && !d.body.trim()) {
      setError(p.needsContent);
      return;
    }
    start(async () => {
      const fd = new FormData();
      for (const k of ["title", "body", "cta", "href"] as const) fd.set(k, d[k]);
      if (d.on) fd.set("on", "on");
      fd.set("i18n", JSON.stringify(d.i18n));
      if (file) fd.set("image", file);
      else if (removeImage) fd.set("removeImage", "on");
      const r = await savePopupSlideAction(slide?.id ?? null, fd);
      if (!r.ok) return setError(r.error);
      setError(null);
      toast.success(r.message ?? ct.done);
      setOpen(false);
    });
  };

  const box = "w-full rounded-control border border-line-strong bg-surface px-3";
  return (
    <>
      {slide ? (
        <Button size="iconSm" variant="ghost" onClick={openEditor} aria-label={label ? `${p.edit}: ${label}` : p.edit}>
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
      ) : (
        <Button size="sm" onClick={openEditor} disabled={disabled}>
          <Plus className="size-4" aria-hidden="true" />
          {p.add}
        </Button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={slide ? p.edit : p.add}
        size="lg"
        footer={
          <div className="flex items-center gap-3">
            {error && (
              <p role="alert" className="min-w-0 flex-1 text-sm text-danger">
                {error}
              </p>
            )}
            <Button size="lg" className="ml-auto" loading={pending} onClick={save}>
              {p.save}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <PopupPreview slides={[preview]} theme={theme} compact />
          <LangTabs value={lang} onChange={setLang} label={ct.langTabs} />
          {lang !== "th" && <p className="-mt-2 text-xs text-ink-3">{ct.langHint}</p>}

          {lang === "th" && (
            <div className="rounded-control bg-panel p-3 text-sm">
              <p className="font-medium">{p.picture}</p>
              <p className="text-xs text-ink-3">{p.pictureHint}</p>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="mt-2 block w-full text-sm file:mr-3 file:rounded-[8px] file:border-0 file:bg-surface file:px-3 file:py-2 file:font-semibold"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setRemoveImage(false);
                  setError(null);
                  setD({ ...d, imagePreview: f ? URL.createObjectURL(f) : imageSrc(slide?.image, 720) });
                }}
              />
              {slide?.image && !file && (
                <label className="mt-2 inline-flex items-center gap-2 text-danger">
                  <input
                    type="checkbox"
                    checked={removeImage}
                    onChange={(e) => {
                      setRemoveImage(e.target.checked);
                      setD({ ...d, imagePreview: e.target.checked ? null : imageSrc(slide.image, 720) });
                    }}
                    className="size-4"
                  />
                  {p.removePicture}
                </label>
              )}
            </div>
          )}

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-ink-3">{p.headline}</span>
            <input
              value={own("title")}
              maxLength={POPUP_LIMITS.title}
              onChange={(e) => setWord("title", e.target.value)}
              placeholder={lang === "th" ? p.headlinePlaceholder : d.title}
              className={cn(box, "h-10")}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-ink-3">{p.message}</span>
            <textarea
              value={own("body")}
              maxLength={POPUP_LIMITS.body}
              rows={3}
              onChange={(e) => setWord("body", e.target.value)}
              placeholder={lang === "th" ? p.messagePlaceholder : d.body}
              className={cn(box, "py-2 leading-relaxed")}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-ink-3">{p.cta}</span>
              <input
                value={own("cta")}
                maxLength={POPUP_LIMITS.cta}
                onChange={(e) => setWord("cta", e.target.value)}
                placeholder={lang === "th" ? p.ctaPlaceholder : d.cta || p.ctaPlaceholder}
                className={cn(box, "h-10")}
              />
            </label>
            {lang === "th" && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-ink-3">{p.href}</span>
                <input
                  value={d.href}
                  list="popup-links"
                  maxLength={POPUP_LIMITS.href}
                  inputMode="url"
                  onChange={(e) => setD({ ...d, href: e.target.value })}
                  placeholder="/promotions"
                  className={cn(box, "h-10")}
                />
                <datalist id="popup-links">
                  {LINKS.map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </label>
            )}
          </div>
          {lang === "th" && <p className="-mt-2 text-xs text-ink-3">{p.hrefHint}</p>}

          {lang === "th" && (
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.on} onChange={(e) => setD({ ...d, on: e.target.checked })} className="size-4 accent-[var(--color-brand)]" />
              {p.showToggle}
            </label>
          )}
          {!d.imagePreview && !d.title.trim() && !d.body.trim() && (
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              <ImagePlus className="size-3.5" aria-hidden="true" />
              {p.needsContent}
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
