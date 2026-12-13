"use client";

import { ArrowDown, ArrowUp, ImagePlus, Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { LangTabs } from "@/components/admin/lang-tabs";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { GAME_CATEGORIES, LOBBY_LIMITS, type GameCategory, type LobbyI18n } from "@/domain/lobby";
import { imageSrc } from "@/domain/media-ref";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { deleteLobbyGameAction, moveLobbyGameAction, saveLobbyGameAction } from "@/server/actions/admin";
import type { LobbyGame } from "@/server/services/lobby";

/**
 * A cover's address here. Covers bundled with the member site ("/games/x.webp") have copies in this
 * app's public/static/games, outside the signed-in pages.
 */
const coverSrc = (ref: string | null | undefined, width: number) => (ref?.startsWith("/games/") ? `/static${ref}` : imageSrc(ref, width));

/** The cover as the member site shows it: a portrait 3:4 tile over the game's tint. */
function Cover({ src, hue, className }: { src: string | null; hue: number; className?: string }) {
  return (
    <span
      className={cn("relative block aspect-[3/4] shrink-0 overflow-hidden rounded-control", className)}
      style={{ background: `linear-gradient(160deg, oklch(0.42 0.12 ${hue}), oklch(0.22 0.08 ${hue}))` }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
      ) : null}
    </span>
  );
}

/** One game in the list; `onHome`: its cover is among those the member site's home page shows now. */
export function LobbyRow({ game, first, last, onHome }: { game: LobbyGame; first: boolean; last: boolean; onHome: boolean }) {
  const { t } = useI18n();
  const ct = t.admin.content;
  const lb = ct.lobby;
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();
  const act = (fn: () => ReturnType<typeof moveLobbyGameAction>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? ct.done);
      else toast.error(r.error);
    });
  return (
    <li className="flex items-center gap-3 rounded-card border border-line bg-surface p-2.5 shadow-card">
      <Cover src={coverSrc(game.image, 160)} hue={game.hue} className="w-14" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{game.name}</p>
        <p className="truncate text-xs text-ink-3">{game.blurb || "-"}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {game.active ? <Badge tone="success">{lb.shown}</Badge> : <Badge tone="outline">{lb.hidden}</Badge>}
          {onHome && <Badge tone="gold">{lb.onHome}</Badge>}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button size="iconSm" variant="ghost" disabled={first || pending} onClick={() => act(() => moveLobbyGameAction(game.id, -1))} aria-label={lb.up}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </Button>
        <Button size="iconSm" variant="ghost" disabled={last || pending} onClick={() => act(() => moveLobbyGameAction(game.id, 1))} aria-label={lb.down}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </Button>
        <LobbyEditor game={game} />
        <Button
          size="iconSm"
          variant="dangerGhost"
          disabled={pending}
          onClick={async () => {
            const answer = await ask({ title: lb.deleteTitle, tone: "danger", details: [[lb.name, game.name]], confirmLabel: lb.delete });
            if (answer.ok) act(() => deleteLobbyGameAction(game.id));
          }}
          aria-label={lb.delete}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

type Draft = { name: string; category: GameCategory; blurb: string; active: boolean; i18n: LobbyI18n };

/** Add a game (`game` null, with a category to start in) or edit one: name, tab, description, cover. */
export function LobbyEditor({ game, category = "hot" }: { game: LobbyGame | null; category?: GameCategory }) {
  const ct = useI18n().t.admin.content;
  const lb = ct.lobby;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Locale>("th");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const fromProps = (): Draft => ({
    name: game?.name ?? "",
    category: game?.category ?? category,
    blurb: game?.blurb ?? "",
    active: game?.active ?? true,
    i18n: structuredClone(game?.i18n ?? {}),
  });
  const [d, setD] = useState<Draft>(fromProps);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(coverSrc(game?.image, 480));
  const box = "h-10 w-full rounded-control border border-line-strong bg-surface px-3";
  const other = lang === "th" ? null : (lang as Exclude<Locale, "th">);
  const blurbOf = () => (other ? (d.i18n[other]?.blurb ?? "") : d.blurb);
  const setBlurb = (value: string) => setD(other ? { ...d, i18n: { ...d.i18n, [other]: { blurb: value } } } : { ...d, blurb: value });

  const openEditor = () => {
    setLang("th");
    setD(fromProps());
    setFile(null);
    setPreview(coverSrc(game?.image, 480));
    setError(null);
    setOpen(true);
  };

  return (
    <>
      {game ? (
        <Button size="iconSm" variant="ghost" onClick={openEditor} aria-label={lb.edit}>
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
      ) : (
        <Button size="sm" onClick={openEditor}>
          <ImagePlus className="size-4" aria-hidden="true" />
          {lb.add}
        </Button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={game ? lb.edit : lb.add}
        footer={
          <div className="flex items-center gap-3">
            {error && <p className="min-w-0 flex-1 text-sm text-danger">{error}</p>}
            <Button
              size="lg"
              className="ml-auto"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const fd = new FormData();
                  fd.set("name", d.name);
                  fd.set("category", d.category);
                  fd.set("blurb", d.blurb);
                  if (d.active) fd.set("active", "on");
                  fd.set("i18n", JSON.stringify(d.i18n));
                  if (file) fd.set("image", file);
                  const r = await saveLobbyGameAction(game?.id ?? null, fd);
                  if (!r.ok) return setError(r.error);
                  setError(null);
                  toast.success(r.message ?? ct.done);
                  setOpen(false);
                })
              }
            >
              {lb.save}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex gap-4">
            <Cover src={preview} hue={game?.hue ?? 30} className="w-28" />
            <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
              <p className="font-medium">{lb.cover}</p>
              <p className="text-xs text-ink-3">{lb.coverHint}</p>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label={lb.cover}
                className="block w-full text-sm file:mr-3 file:rounded-[8px] file:border-0 file:bg-panel file:px-3 file:py-2 file:font-semibold"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setPreview(f ? URL.createObjectURL(f) : coverSrc(game?.image, 480));
                }}
              />
            </div>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-ink-3">{lb.name}</span>
            <input value={d.name} maxLength={LOBBY_LIMITS.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Fortune Lions" className={box} />
          </label>

          <fieldset>
            <legend className="mb-1.5 text-xs text-ink-3">{lb.category}</legend>
            <div className="flex flex-wrap gap-2">
              {GAME_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={d.category === c}
                  onClick={() => setD({ ...d, category: c })}
                  className={cn("h-9 rounded-full border-2 px-3 text-sm", d.category === c ? "border-brand font-semibold" : "border-line")}
                >
                  {lb.categories[c]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-2">
            <LangTabs value={lang} onChange={setLang} label={ct.langTabs} />
            {lang !== "th" && <p className="text-xs text-ink-3">{ct.langHint}</p>}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-ink-3">{lb.blurb}</span>
              <textarea
                value={blurbOf()}
                maxLength={LOBBY_LIMITS.blurb}
                onChange={(e) => setBlurb(e.target.value)}
                placeholder={other ? d.blurb : undefined}
                rows={2}
                className="rounded-control border border-line-strong px-3 py-2"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="size-4 accent-[var(--color-brand)]" />
            {lb.active}
          </label>
        </div>
      </Sheet>
    </>
  );
}
