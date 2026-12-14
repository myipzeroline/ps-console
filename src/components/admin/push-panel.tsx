"use client";

import { BellRing, Send, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { useRun } from "@/components/admin/forms";
import { Table, Td, Th } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { BROADCAST_LIMITS, BROADCAST_LINKS, PUSH_LANGS, parseAudience, type BroadcastLink, type PushLang } from "@/domain/push";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime, formatNumber } from "@/i18n/format";
import { cancelBroadcastAction, pushAudienceAction, sendBroadcastAction } from "@/server/actions/admin";
import type { PushView } from "@/server/services/push";

const LANG_NAMES: Record<PushLang, string> = { th: "ไทย", en: "English", km: "ខ្មែរ", lo: "ລາວ" };
const STATUS_TONE = { sending: "warning", done: "success", cancelled: "outline" } as const;

/**
 * Phone notifications: how many members have them on, what the system sends by itself, and a broadcast staff
 * write (in the member site's languages, to everyone or to members away a while), with a phone preview and
 * the number of members it will reach. Sent broadcasts below, with how many were delivered.
 */
export function PushPanel({ view }: { view: PushView }) {
  const { t, lang } = useI18n();
  const p = t.admin.content.push;
  const ask = useConfirm();
  const { pending, run } = useRun();
  const [tab, setTab] = useState<PushLang>("th");
  const [texts, setTexts] = useState<Record<PushLang, { title: string; body: string }>>(() => ({
    th: { title: "", body: "" },
    en: { title: "", body: "" },
    km: { title: "", body: "" },
    lo: { title: "", body: "" },
  }));
  const [link, setLink] = useState<BroadcastLink>("/promotions");
  const [mode, setMode] = useState<"all" | "away">("all");
  const [days, setDays] = useState("14");
  const [reach, setReach] = useState<number | null>(null);
  const audience = mode === "all" ? "all" : `away:${Math.max(1, Math.min(365, Math.floor(Number(days) || 0)))}`;
  const usable = view.ready && view.installed;

  // How many members the chosen audience reaches, asked again when it changes.
  useEffect(() => {
    if (!usable || !parseAudience(audience)) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void pushAudienceAction(audience).then((r) => {
        if (live && r.ok) setReach(r.data.members);
      });
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [audience, usable]);

  const set = (key: "title" | "body", value: string) => setTexts({ ...texts, [tab]: { ...texts[tab], [key]: value } });
  const shown = texts[tab].title || texts[tab].body ? texts[tab] : texts.th;
  const audienceLabel = (a: string) => {
    const parsed = parseAudience(a);
    return parsed?.kind === "away" ? fmt(p.awayTerm, { n: parsed.days }) : p.everyone;
  };

  return (
    <div className="flex flex-col gap-6">
      {!view.ready && <p className="rounded-control bg-warning-soft px-3 py-2 text-sm text-warning">{p.notReady}</p>}
      {view.ready && !view.installed && <p className="rounded-control bg-warning-soft px-3 py-2 text-sm text-warning">{p.notInstalled}</p>}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4">
        {(
          [
            [p.members, view.members],
            [p.devices, view.devices],
            [p.waiting, view.waiting],
            [p.failed, view.failed],
          ] as const
        ).map(([label, n]) => (
          <div key={label} className="bg-surface px-4 py-3">
            <dt className="text-xs text-ink-3">{label}</dt>
            <dd className="tnum mt-1 text-xl font-semibold">{formatNumber(n)}</dd>
          </div>
        ))}
      </dl>

      <Card className="p-5">
        <h2 className="text-sm font-semibold">{p.auto}</h2>
        <ul className="mt-2 grid gap-1.5 text-sm text-ink-2 sm:grid-cols-2">
          {p.autoList.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <BellRing className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold">{p.compose}</h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const answer = await ask({
                title: p.confirm,
                details: [
                  [p.heading, texts.th.title || "-"],
                  [p.message, texts.th.body || "-"],
                  [p.link, p.links[link]],
                  [p.audience, `${audienceLabel(audience)}${reach !== null ? ` · ${fmt(p.reach, { n: formatNumber(reach) })}` : ""}`],
                ],
              });
              if (!answer.ok) return;
              run(
                () => sendBroadcastAction({ texts, link, audience }),
                () => setTexts({ th: { title: "", body: "" }, en: { title: "", body: "" }, km: { title: "", body: "" }, lo: { title: "", body: "" } }),
              );
            }}
          >
            <div role="tablist" aria-label={p.compose} className="flex flex-wrap gap-1.5">
              {PUSH_LANGS.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={tab === l}
                  onClick={() => setTab(l)}
                  className={`min-h-9 rounded-full border px-3 text-sm ${tab === l ? "border-brand bg-brand-soft font-semibold text-brand-soft-ink" : "border-line text-ink-2 hover:bg-panel"}`}
                >
                  {LANG_NAMES[l]}
                  {l === "th" ? " *" : ""}
                </button>
              ))}
            </div>
            <p className="-mt-2 text-xs text-ink-3">{p.langHint}</p>
            <Field label={p.heading} htmlFor="push-title" hint={`${texts[tab].title.length}/${BROADCAST_LIMITS.title}`}>
              <Input
                id="push-title"
                maxLength={BROADCAST_LIMITS.title}
                value={texts[tab].title}
                placeholder={tab === "th" ? "" : texts.th.title}
                onChange={(e) => set("title", e.target.value)}
              />
            </Field>
            <Field label={p.message} htmlFor="push-body" hint={`${texts[tab].body.length}/${BROADCAST_LIMITS.body}`}>
              <Textarea
                id="push-body"
                rows={3}
                maxLength={BROADCAST_LIMITS.body}
                value={texts[tab].body}
                placeholder={tab === "th" ? "" : texts.th.body}
                onChange={(e) => set("body", e.target.value)}
              />
            </Field>
            <Field label={p.link} htmlFor="push-link">
              <select
                id="push-link"
                value={link}
                onChange={(e) => setLink(e.target.value as BroadcastLink)}
                className="h-11 rounded-control border border-line-strong bg-surface px-3 text-sm"
              >
                {BROADCAST_LINKS.map((l) => (
                  <option key={l} value={l}>
                    {p.links[l]}
                  </option>
                ))}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{p.audience}</legend>
              <label className="inline-flex min-h-8 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="push-audience"
                  checked={mode === "all"}
                  onChange={() => setMode("all")}
                  className="size-4 accent-[var(--color-brand)]"
                />
                {p.everyone}
              </label>
              <label className="inline-flex min-h-8 flex-wrap items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="push-audience"
                  checked={mode === "away"}
                  onChange={() => setMode("away")}
                  className="size-4 accent-[var(--color-brand)]"
                />
                {p.away}
                <input
                  aria-label={p.days}
                  inputMode="numeric"
                  value={days}
                  onFocus={() => setMode("away")}
                  onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  className="tnum h-9 w-16 rounded-control border border-line-strong bg-surface px-2 text-right text-sm"
                />
                {p.days}
              </label>
              {usable && reach !== null && <p className="tnum text-sm font-medium text-brand">{fmt(p.reach, { n: formatNumber(reach) })}</p>}
            </fieldset>
            <Button type="submit" loading={pending} disabled={!usable || !texts.th.title.trim() || !texts.th.body.trim()} className="self-start">
              <Send className="size-4" aria-hidden="true" />
              {p.send}
            </Button>
          </form>

          {/* How a phone's lock screen shows it */}
          <div>
            <p className="text-xs text-ink-3">{p.preview}</p>
            <div className="mt-2 rounded-[1.5rem] bg-ink p-3">
              <div className="flex gap-3 rounded-2xl bg-white/92 p-3 text-ink shadow-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/static/brand/icon.png" alt="" className="size-9 shrink-0 rounded-lg" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{shown.title || p.heading}</p>
                  <p className="line-clamp-3 text-[0.8125rem] leading-snug text-ink-2">{shown.body || p.message}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <section aria-labelledby="push-history">
        <SectionTitle id="push-history">{p.history}</SectionTitle>
        {view.broadcasts.length === 0 ? (
          <p className="rounded-card border border-dashed border-line px-4 py-6 text-center text-sm text-ink-3">{p.none}</p>
        ) : (
          <Table minWidth={720}>
            <thead>
              <tr>
                <Th>{p.cols.at}</Th>
                <Th>{p.cols.title}</Th>
                <Th>{p.cols.audience}</Th>
                <Th>{p.cols.status}</Th>
                <Th align="right">{p.cols.sent}</Th>
                <Th align="right">{p.cols.failed}</Th>
                <Th>{p.cols.by}</Th>
                <Th align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {view.broadcasts.map((b) => (
                <tr key={b.id}>
                  <Td className="tnum whitespace-nowrap">{formatDateTime(b.createdAt, lang)}</Td>
                  <Td className="max-w-[16rem] truncate">{b.title}</Td>
                  <Td>{audienceLabel(b.audience)}</Td>
                  <Td>
                    <Badge tone={STATUS_TONE[b.status]}>{p.status[b.status]}</Badge>
                  </Td>
                  <Td align="right" className="tnum">
                    {formatNumber(b.sent)}
                  </Td>
                  <Td align="right" className="tnum">
                    {formatNumber(b.failed)}
                  </Td>
                  <Td>{b.by ?? "-"}</Td>
                  <Td align="right">
                    {b.status === "sending" && (
                      <Button
                        size="sm"
                        variant="dangerGhost"
                        disabled={pending}
                        onClick={async () => {
                          const answer = await ask({ title: p.cancelConfirm, tone: "danger", confirmLabel: p.cancel });
                          if (answer.ok) run(() => cancelBroadcastAction(b.id));
                        }}
                      >
                        <Square className="size-3.5" aria-hidden="true" />
                        {p.cancel}
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
