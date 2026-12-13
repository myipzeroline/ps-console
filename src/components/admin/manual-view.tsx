"use client";

import { ArrowRight, ChevronDown, CircleHelp, CircleUserRound, Languages, ListChecks, Lock, LogIn, Search, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { inputClass } from "@/components/ui/field";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import type { Manual, ManualPage } from "@/content/manual/types";
import { cn } from "@/lib/cn";
import { NAV } from "./nav-items";

/** Each group of pages wears its menu's icon, so the guide reads like the menu it explains. */
const ICONS: Record<string, LucideIcon> = Object.fromEntries(NAV.map((s) => [s.key, s.icon]));
const iconOf = (id: string): LucideIcon => ICONS[id] ?? CircleUserRound;

/** Every word typed must appear somewhere in the text (Thai has no spaces between words, so a word is matched anywhere). */
function matcher(query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (...texts: (string | readonly string[] | undefined)[]) => {
    if (terms.length === 0) return true;
    const hay = texts.flat().filter(Boolean).join("\n").toLowerCase();
    return terms.every((t) => hay.includes(t));
  };
}

/**
 * The back-office user guide: getting started, the daily checklist, each menu's pages (with a link, or a
 * mark when the reader can't open it), and common questions. Search filters it as you type.
 */
export function ManualView({ manual: m, closed, notice }: { manual: Manual; closed: string[]; notice: string | null }) {
  const [query, setQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const q = useDeferredValue(query);
  const hit = matcher(q);
  const searching = q.trim() !== "";
  const isClosed = (p: ManualPage) => closed.includes(p.id);

  const start = m.start.items.filter((i) => hit(i.title, i.text));
  const daily = hit(m.daily.title, m.daily.intro, m.daily.steps);
  const groups = m.groups
    .map((g) => {
      const mine = g.pages.filter((p) => !mineOnly || !isClosed(p));
      return { ...g, pages: hit(g.title) ? mine : mine.filter((p) => hit(p.title, p.what, p.steps, p.careful)) };
    })
    .filter((g) => g.pages.length > 0);
  const faq = m.faq.items.filter((i) => hit(i.q, i.a));
  const toc = [
    ...(start.length ? [{ id: m.start.id, title: m.start.title }] : []),
    ...(daily ? [{ id: m.daily.id, title: m.daily.title }] : []),
    ...groups.map((g) => ({ id: g.id, title: g.title })),
    ...(faq.length ? [{ id: m.faq.id, title: m.faq.title }] : []),
  ];
  const active = useActiveSection(toc.map((s) => s.id));

  // Opened at an anchor (/manual#finance): the guide streams in after the browser looked for it, and the
  // text moves once the fonts load, so go there now and again then.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const go = () => document.getElementById(id)?.scrollIntoView();
    go();
    void document.fonts?.ready.then(go);
  }, []);

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,46rem)_13.5rem] xl:items-start xl:gap-8">
      <div className="min-w-0 max-w-[46rem]">
        {notice && (
          <p className="mb-4 flex items-start gap-2 rounded-control bg-brand-soft px-3.5 py-2.5 text-sm text-brand-soft-ink">
            <Languages className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{m.search}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={m.search} className={cn(inputClass, "pl-9")} />
          </label>
          {closed.length > 0 && (
            <label className="flex shrink-0 items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
              {m.mineOnly}
            </label>
          )}
        </div>

        {toc.length > 0 && <MobileContents title={m.contents} toc={toc} />}

        {toc.length === 0 ? (
          <Card className="mt-6">
            <EmptyState icon={<Search className="size-5" aria-hidden="true" />} title={m.noResults} />
          </Card>
        ) : (
          <div className="mt-2">
            {start.length > 0 && (
              <Section id={m.start.id} icon={LogIn} title={m.start.title}>
                <Card className="divide-y divide-line">
                  {start.map((i) => (
                    <div key={i.title} className="px-5 py-4">
                      <h3 className="font-semibold text-ink">{i.title}</h3>
                      <p className="mt-1 text-ink-2">{i.text}</p>
                    </div>
                  ))}
                </Card>
              </Section>
            )}

            {daily && (
              <Section id={m.daily.id} icon={ListChecks} title={m.daily.title}>
                <p className="-mt-1 mb-3 text-ink-2">{m.daily.intro}</p>
                <Card className="px-5 py-4">
                  <Steps steps={m.daily.steps} />
                </Card>
              </Section>
            )}

            {groups.map((g) => (
              <Section key={g.id} id={g.id} icon={iconOf(g.id)} title={g.title}>
                <Card className="divide-y divide-line">
                  {g.pages.map((p) => (
                    <PageEntry key={p.id} page={p} closed={isClosed(p)} m={m} />
                  ))}
                </Card>
              </Section>
            ))}

            {faq.length > 0 && (
              <Section id={m.faq.id} icon={CircleHelp} title={m.faq.title}>
                <Card className="divide-y divide-line">
                  {faq.map((i) => (
                    // A search opens the answers it found.
                    <details key={i.q} open={searching || undefined} className="group">
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-5 py-3.5 font-medium text-ink hover:bg-panel/60 [&::-webkit-details-marker]:hidden">
                        {i.q}
                        <ChevronDown
                          className="mt-0.5 size-4 shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                          aria-hidden="true"
                        />
                      </summary>
                      <p className="px-5 pb-4 text-ink-2">{i.a}</p>
                    </details>
                  ))}
                </Card>
              </Section>
            )}
          </div>
        )}
      </div>

      {toc.length > 0 && (
        <nav aria-label={m.contents} className="sticky top-20 hidden xl:block">
          <p className="mb-2 text-sm font-semibold text-ink">{m.contents}</p>
          <ul className="flex flex-col border-l border-line">
            {toc.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  aria-current={active === s.id ? "location" : undefined}
                  className={cn(
                    "-ml-px block border-l-2 py-1.5 pr-2 pl-3 text-sm transition-colors duration-150",
                    active === s.id ? "border-brand font-medium text-brand" : "border-transparent text-ink-2 hover:border-line-strong hover:text-ink",
                  )}
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function Section({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-8">
      <h2 id={`${id}-title`} className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
        <Icon className="size-5 shrink-0 text-ink-3" strokeWidth={1.75} aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function PageEntry({ page: p, closed, m }: { page: ManualPage; closed: boolean; m: Manual }) {
  return (
    <article id={p.id} aria-labelledby={`${p.id}-title`} className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <h3 id={`${p.id}-title`} className="font-semibold text-ink">
          {p.title}
        </h3>
        {closed ? (
          <Badge tone="outline">
            <Lock className="size-3.5" aria-hidden="true" />
            {m.noAccess}
          </Badge>
        ) : (
          p.href && (
            <Link href={p.href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand underline-offset-4 hover:underline">
              {m.open}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          )
        )}
      </div>
      <p className="mt-1 text-ink-2">{p.what}</p>
      {p.steps && (
        <div className="mt-3.5">
          <h4 className="mb-2 text-sm font-semibold text-ink">{m.steps}</h4>
          <Steps steps={p.steps} />
        </div>
      )}
      {p.careful && (
        <div className="mt-3.5 rounded-control bg-warning-soft px-4 py-3">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-warning">
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            {m.careful}
          </h4>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-sm text-ink marker:text-warning">
            {p.careful.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function Steps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {steps.map((s, i) => (
        <li key={s} className="flex gap-3 text-ink">
          <span
            className="tnum mt-px grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-ink"
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** The contents on narrower screens: folded above the guide, closing again once a section is chosen. */
function MobileContents({ title, toc }: { title: string; toc: { id: string; title: string }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={ref} className="group mt-3 rounded-card border border-line bg-surface xl:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-ink-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <ul className="grid grid-cols-1 gap-x-4 border-t border-line px-4 py-2 sm:grid-cols-2">
        {toc.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} onClick={() => ref.current?.removeAttribute("open")} className="block py-1.5 text-sm text-ink-2 hover:text-ink">
              {s.title}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The section being read: the last one whose top has passed just under the header (the last one at the very bottom). */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(" ");
  useEffect(() => {
    const els = key
      .split(" ")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (els.length === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = els[0];
      for (const el of els) {
        if (el.getBoundingClientRect().top > 120) break;
        current = el;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = els[els.length - 1];
      setActive(current.id);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key]);
  return active;
}
