"use client";

import { ImageUp, RotateCcw } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { LangTabs } from "@/components/admin/lang-tabs";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { BRAND_LIMITS, BRAND_PAGES, BRAND_SLOTS, cleanBrandText, type BrandPage, type BrandSlot, type BrandText, type Branding, type Text5 } from "@/domain/branding";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import type { AnyActionResult } from "@/lib/action";
import { saveBrandingAction, setBrandImageAction } from "@/server/actions/admin";
import type { BrandDefaults } from "@/server/data/branding";
import { imageSrc } from "@/domain/media-ref";
import builtInLogo from "@/assets/brand/pussymobi-logo.webp";

const MAX_BYTES = 2 * 1024 * 1024;

function useRun() {
  const toast = useToast();
  const done = useI18n().t.admin.content.done;
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<AnyActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message ?? done);
        after?.();
      } else toast.error(r.error);
    });
  return { pending, run };
}

export function BrandingForm({ branding, defaults }: { branding: Branding; defaults: Record<Locale, BrandDefaults> }) {
  return (
    <div className="flex flex-col gap-6">
      <TextSection initial={branding} defaults={defaults} />
      <ImageSection branding={branding} />
    </div>
  );
}

function TextSection({ initial, defaults }: { initial: Branding; defaults: Record<Locale, BrandDefaults> }) {
  const { t } = useI18n();
  const bd = t.admin.content.branding;
  const ask = useConfirm();
  const toast = useToast();
  const { pending, run } = useRun();
  const [lang, setLang] = useState<Locale>("th");
  const [v, setV] = useState<BrandText>(() => cleanBrandText(initial));
  const [saved, setSaved] = useState<BrandText>(() => cleanBrandText(initial));
  const base = defaults[lang];

  /** What visitors would see if this field stayed empty. */
  const fallback = (text: Text5 | undefined, builtIn: string) => (lang !== "th" && text?.th?.trim()) || builtIn;
  const set = (key: "name" | "adminName" | "tagline" | "description" | "homeTitle" | "homeText", value: string) => setV({ ...v, [key]: { ...v[key], [lang]: value } });
  const setPage = (page: BrandPage, key: "title" | "description", value: string) =>
    setV({ ...v, pages: { ...v.pages, [page]: { ...v.pages[page], [key]: { ...v.pages[page]?.[key], [lang]: value } } } });
  const siteName = v.name[lang]?.trim() || fallback(v.name, base.name);
  const homeText = v.homeText[lang] ?? "";

  /** Changed fields as label → "before → after", for the confirmation. */
  const changed = () => {
    const next = cleanBrandText(v);
    const rows: [string, string][] = [];
    const add = (label: string, a: Text5 | undefined, b: Text5 | undefined) => {
      for (const l of Object.keys({ ...a, ...b }) as Locale[]) {
        if ((a?.[l] ?? "") !== (b?.[l] ?? "")) rows.push([`${label} · ${l}`, `${a?.[l] || "-"} → ${b?.[l] || "-"}`]);
      }
    };
    add(bd.name, saved.name, next.name);
    add(bd.adminName, saved.adminName, next.adminName);
    add(bd.tagline, saved.tagline, next.tagline);
    add(bd.siteDescription, saved.description, next.description);
    for (const p of BRAND_PAGES) {
      add(`${bd.pageNames[p]} · ${bd.pageTitle}`, saved.pages[p]?.title, next.pages[p]?.title);
      add(`${bd.pageNames[p]} · ${bd.pageDescription}`, saved.pages[p]?.description, next.pages[p]?.description);
    }
    add(`${bd.home} · ${bd.homeTitle}`, saved.homeTitle, next.homeTitle);
    // The text itself is too long for the confirmation: its length says it changed.
    for (const l of Object.keys({ ...saved.homeText, ...next.homeText }) as Locale[]) {
      const a = saved.homeText[l] ?? "";
      const b = next.homeText[l] ?? "";
      if (a !== b) rows.push([`${bd.home} · ${bd.homeText} · ${l}`, `${a.length} → ${fmt(bd.chars, { n: b.length, max: BRAND_LIMITS.homeText })}`]);
    }
    if (saved.hideName !== next.hideName) rows.push([bd.hideName, next.hideName ? t.common.on : t.common.off]);
    return { next, rows };
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const { next, rows } = changed();
        if (rows.length === 0) return toast.info(t.admin.shell.confirm.noChanges);
        const answer = await ask({ title: bd.confirm, details: rows });
        if (!answer.ok) return;
        run(
          () => saveBrandingAction(next),
          () => {
            setSaved(next);
            setV(next);
          },
        );
      }}
    >
      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-semibold">{bd.texts}</h2>
        <LangTabs value={lang} onChange={setLang} label={t.admin.content.langTabs} />
        {lang !== "th" && <p className="text-xs text-ink-3">{bd.langHint}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={bd.name} htmlFor="brand-name">
            <Input id="brand-name" maxLength={BRAND_LIMITS.name} value={v.name[lang] ?? ""} placeholder={fallback(v.name, base.name)} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label={bd.adminName} htmlFor="brand-admin-name">
            <Input
              id="brand-admin-name"
              maxLength={BRAND_LIMITS.adminName}
              value={v.adminName[lang] ?? ""}
              placeholder={(lang !== "th" && v.adminName.th?.trim()) || siteName}
              onChange={(e) => set("adminName", e.target.value)}
            />
          </Field>
        </div>
        <Field label={bd.tagline} htmlFor="brand-tagline">
          <Input id="brand-tagline" maxLength={BRAND_LIMITS.tagline} value={v.tagline[lang] ?? ""} placeholder={fallback(v.tagline, base.tagline)} onChange={(e) => set("tagline", e.target.value)} />
        </Field>
        <Field label={bd.siteDescription} htmlFor="brand-description">
          <Textarea
            id="brand-description"
            maxLength={BRAND_LIMITS.description}
            value={v.description[lang] ?? ""}
            placeholder={fallback(v.description, base.description)}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>

        <h3 className="mt-2 text-sm font-semibold">{bd.pages}</h3>
        {BRAND_PAGES.map((p) => (
          <details key={p} className="rounded-control border border-line px-3">
            <summary className="cursor-pointer py-2.5 text-sm font-medium">{bd.pageNames[p]}</summary>
            <div className="flex flex-col gap-3 pb-3">
              <Field label={bd.pageTitle} htmlFor={`brand-${p}-title`}>
                <Input
                  id={`brand-${p}-title`}
                  maxLength={BRAND_LIMITS.pageTitle}
                  value={v.pages[p]?.title?.[lang] ?? ""}
                  placeholder={fallback(v.pages[p]?.title, base.pages[p].title)}
                  onChange={(e) => setPage(p, "title", e.target.value)}
                />
              </Field>
              <Field label={bd.pageDescription} htmlFor={`brand-${p}-description`}>
                <Textarea
                  id={`brand-${p}-description`}
                  maxLength={BRAND_LIMITS.pageDescription}
                  value={v.pages[p]?.description?.[lang] ?? ""}
                  placeholder={fallback(v.pages[p]?.description, base.pages[p].description) || v.description[lang]?.trim() || fallback(v.description, base.description)}
                  onChange={(e) => setPage(p, "description", e.target.value)}
                />
              </Field>
            </div>
          </details>
        ))}

        <details className="rounded-control border border-line px-3">
          <summary className="cursor-pointer py-2.5 text-sm font-medium">{bd.home}</summary>
          <div className="flex flex-col gap-3 pb-3">
            <p className="text-xs text-ink-3">{bd.homeHint}</p>
            <Field label={bd.homeTitle} htmlFor="brand-home-title">
              <Input
                id="brand-home-title"
                maxLength={BRAND_LIMITS.homeTitle}
                value={v.homeTitle[lang] ?? ""}
                placeholder={(lang !== "th" && v.homeTitle.th?.trim()) || fmt(base.homeTitle, { brand: siteName })}
                onChange={(e) => set("homeTitle", e.target.value)}
              />
            </Field>
            <Field label={bd.homeText} htmlFor="brand-home-text" hint={fmt(bd.chars, { n: homeText.length, max: BRAND_LIMITS.homeText })}>
              <Textarea
                id="brand-home-text"
                rows={12}
                maxLength={BRAND_LIMITS.homeText}
                value={homeText}
                placeholder={(lang !== "th" && v.homeText.th?.trim()) || fmt(base.homeText, { brand: siteName })}
                onChange={(e) => set("homeText", e.target.value)}
              />
            </Field>
            {homeText === "" ? (
              // Placeholder text can't be edited: put it in the fields to change from there.
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() =>
                  setV({
                    ...v,
                    homeTitle: { ...v.homeTitle, [lang]: v.homeTitle[lang] || fmt(base.homeTitle, { brand: siteName }) },
                    homeText: { ...v.homeText, [lang]: fmt(base.homeText, { brand: siteName }) },
                  })
                }
              >
                {bd.homeStart}
              </Button>
            ) : null}
          </div>
        </details>

        <label className="inline-flex min-h-8 items-start gap-2 text-sm">
          <input type="checkbox" checked={v.hideName} onChange={(e) => setV({ ...v, hideName: e.target.checked })} className="mt-1 size-4 shrink-0 accent-[var(--color-brand)]" />
          <span>{bd.hideName}</span>
        </label>
        <Button type="submit" loading={pending} className="self-start">
          {bd.save}
        </Button>
      </Card>
    </form>
  );
}

function ImageSection({ branding }: { branding: Branding }) {
  const bd = useI18n().t.admin.content.branding;
  return (
    <Card className="p-5">
      <h2 className="font-semibold">{bd.images}</h2>
      <p className="mt-1 text-xs text-ink-3">{bd.fileRule}</p>
      <ul className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {BRAND_SLOTS.map((slot) => (
          <ImageSlot key={slot} slot={slot} file={branding[slot]} siteLogo={slot === "adminLogo" ? branding.logo : null} />
        ))}
      </ul>
    </Card>
  );
}

/** What each slot shows until staff upload their own (the member site carries the same files). */
const BUILT_IN: Record<BrandSlot, string> = {
  logo: builtInLogo.src,
  adminLogo: builtInLogo.src,
  icon: "/static/brand/icon.png",
  share: "/static/brand/share.jpg",
};

/** `siteLogo`: the uploaded site logo, which an empty back-office logo falls back to. */
function ImageSlot({ slot, file, siteLogo }: { slot: BrandSlot; file: string | null; siteLogo: string | null }) {
  const bd = useI18n().t.admin.content.branding;
  const ask = useConfirm();
  const toast = useToast();
  const { pending, run } = useRun();
  const input = useRef<HTMLInputElement>(null);
  return (
    <li className="flex flex-col gap-3 rounded-control border border-line p-4">
      <div>
        <p className="text-sm font-semibold">{bd.slots[slot]}</p>
        <p className="text-xs text-ink-3">{bd.hints[slot]}</p>
      </div>
      {/* The picture is laid over a box of fixed height and fitted inside it, whatever its own size. */}
      <div className={`relative overflow-hidden rounded-control ${slot === "icon" || slot === "share" ? "h-40" : "h-28"} ${slot === "adminLogo" ? "bg-ink" : "bg-panel"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={file || siteLogo ? (imageSrc(file ?? siteLogo, 640) ?? "") : BUILT_IN[slot]}
          alt={bd.slots[slot]}
          className="absolute inset-0 size-full object-contain p-3"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" loading={pending} onClick={() => input.current?.click()}>
          <ImageUp className="size-4" aria-hidden="true" />
          {bd.upload}
        </Button>
        {file ? (
          <Button
            variant="dangerGhost"
            size="sm"
            disabled={pending}
            onClick={async () => {
              const answer = await ask({ title: bd.resetConfirm, tone: "danger", confirmLabel: bd.reset });
              if (answer.ok) run(() => setBrandImageAction(slot, null));
            }}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {bd.reset}
          </Button>
        ) : (
          // Nothing uploaded: the sites show the built-in picture above, so staff see what is live
          !siteLogo && <span className="rounded-full bg-panel px-2.5 py-1 text-xs text-ink-3">{bd.builtIn}</span>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label={bd.slots[slot]}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (!picked) return;
            // Larger files would exceed the server action body limit and fail without a message.
            if (picked.size > MAX_BYTES) return toast.error(bd.tooBig);
            const form = new FormData();
            form.set("image", picked);
            run(() => setBrandImageAction(slot, form));
          }}
        />
      </div>
    </li>
  );
}
