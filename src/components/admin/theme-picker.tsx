"use client";

import { Check } from "lucide-react";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { DEFAULT_THEME, THEME_GROUPS, THEMES, themeColors, type ThemeId } from "@/domain/themes";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { saveThemeAction } from "@/server/actions/admin";

/** The member site's cream text: the same in every theme (gold comes with the theme). */
const CREAM = "oklch(0.96 0.012 80)";

/**
 * A small slice of the member site's home page in one theme: the header bar, the sign-up button, the
 * section tabs and a balance card, drawn with the colours that theme gives the site.
 */
function SitePreview({ id, label }: { id: ThemeId; label: string }) {
  const p = useI18n().t.admin.shell.theme;
  const c = themeColors(id);
  const tab = "grid h-7 flex-1 place-items-center rounded-[9px] text-[11px] font-semibold";
  return (
    <div
      role="img"
      aria-label={label}
      className="overflow-hidden rounded-[14px] border"
      style={{ borderColor: c.gold700, background: `radial-gradient(120% 70% at 50% -25%, ${c.glow}, transparent 70%), ${c.velvet950}` }}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ background: `linear-gradient(180deg, ${c.ruby700}, ${c.ruby800})`, borderBottom: `1px solid ${c.gold700}` }}>
        <span className="text-sm font-bold tracking-tight" style={{ color: c.gold300 }}>
          PussyMobi
        </span>
        <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold" style={{ color: CREAM, boxShadow: `inset 0 0 0 1px ${c.gold600}` }}>
          {p.previewSignIn}
        </span>
      </div>
      <div className="flex flex-col gap-2.5 p-3">
        <span
          className="grid h-9 place-items-center rounded-[11px] text-xs font-semibold"
          style={{ color: c.ctaInk, background: `linear-gradient(180deg, ${c.ctaTop}, ${c.ctaMid} 55%, ${c.ctaBottom})`, boxShadow: `inset 0 1px 0 ${c.ctaSheen}, inset 0 -2px 0 ${c.ctaEdge}` }}
        >
          {p.previewJoin}
        </span>
        <div className="flex gap-1.5">
          <span className={tab} style={{ color: c.gold300, border: `1px solid ${c.gold400}`, background: `radial-gradient(110% 90% at 50% 12%, ${c.ruby600}, ${c.ruby800})` }}>
            {p.previewGames}
          </span>
          {[p.previewWheel, p.previewCheckin].map((word) => (
            <span key={word} className={tab} style={{ color: c.mist, border: `1px solid ${c.velvet700}`, background: c.velvet900 }}>
              {word}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 rounded-[11px] px-3 py-2" style={{ background: c.velvet850, boxShadow: `inset 0 0 0 1px ${c.gold700}` }}>
          <span className="min-w-0">
            <span className="block text-[10px]" style={{ color: c.mist }}>
              {p.previewBalance}
            </span>
            <span className="tnum block text-base leading-tight font-bold" style={{ color: c.gold300 }}>
              ฿12,480.00
            </span>
          </span>
          <span
            className="shrink-0 rounded-[9px] px-3 py-1.5 text-[11px] font-semibold"
            style={{ color: c.goldInk, background: `linear-gradient(180deg, ${c.gold300}, ${c.gold400} 50%, ${c.gold500})` }}
          >
            {p.previewDeposit}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The member site's themes, each shown as it would look; choosing one changes the member site, not the back office. */
export function ThemePicker({ current }: { current: ThemeId }) {
  const { t: d } = useI18n();
  const sh = d.admin.shell;
  const toast = useToast();
  const ask = useConfirm();
  const [pending, start] = useTransition();
  const [saving, setSaving] = useState<ThemeId | null>(null);
  return (
    <div className="flex flex-col gap-8">
      {THEME_GROUPS.map((group) => (
        <section key={group} aria-labelledby={`themes-${group}`}>
          <h2 id={`themes-${group}`} className="mb-3 text-base font-semibold text-ink">
            {sh.theme.groups[group]}
          </h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            {THEMES.filter((t) => t.group === group).map((t) => {
        const on = t.id === current;
        const name = sh.themes[t.id].name;
        const c = themeColors(t.id);
        return (
          <li key={t.id}>
            <article className={cn("flex h-full flex-col overflow-hidden rounded-card border bg-surface shadow-card", on ? "border-brand ring-2 ring-brand/30" : "border-line")}>
              <div className="bg-panel p-3">
                <SitePreview id={t.id} label={fmt(sh.theme.previewLabel, { name })} />
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex shrink-0 -space-x-1.5 pt-0.5" aria-hidden="true">
                    {[c.velvet900, c.ruby500, c.gold400].map((swatch) => (
                      <span key={swatch} className="size-5 rounded-full border-2 border-surface" style={{ background: swatch }} />
                    ))}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-ink">
                      {name} {t.id === DEFAULT_THEME && <span className="text-xs font-normal text-ink-3">{sh.theme.original}</span>}
                    </h3>
                    <p className="text-sm text-ink-2">{sh.themes[t.id].description}</p>
                  </div>
                </div>
                <div className="mt-auto">
                  {on ? (
                    <p className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-brand">
                      <Check className="size-4" aria-hidden="true" />
                      {sh.theme.active}
                    </p>
                  ) : (
                    <Button
                      variant="secondary"
                      loading={pending && saving === t.id}
                      disabled={pending}
                      onClick={async () => {
                        const answer = await ask({
                          title: sh.confirm.changeTheme,
                          details: [[sh.theme.active, `${sh.themes[current].name} → ${name}`]],
                          note: sh.confirm.changeThemeNote,
                          confirmLabel: fmt(sh.theme.use, { name }),
                        });
                        if (!answer.ok) return;
                        setSaving(t.id);
                        start(async () => {
                          const r = await saveThemeAction(t.id);
                          if (r.ok) toast.success(r.message ?? sh.theme.changed);
                          else toast.error(r.error);
                        });
                      }}
                    >
                      {fmt(sh.theme.use, { name })}
                    </Button>
                  )}
                </div>
              </div>
            </article>
          </li>
        );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
