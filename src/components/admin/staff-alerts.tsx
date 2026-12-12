"use client";

import { AlertTriangle, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { money } from "@/domain/confirm";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { staffAlertsAction } from "@/server/actions/admin";
import type { AgentView } from "@/server/services/agent-credit";

/** A short two-note chime, made on the spot (no sound file). Browsers keep it silent until the page has been used. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const start = ctx.currentTime;
    [880, 1320].forEach((hz, i) => {
      const at = start + i * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.3);
    });
    window.setTimeout(() => void ctx.close(), 1000);
  } catch {
    // no audio here: the toast still shows
  }
}

/**
 * Finance staff hear and see new deposits and withdrawals without reloading, and keep the pussy888
 * agent's credit in view in the header (red when it runs low or cannot be read): every 15 seconds while
 * the tab is in view, then the page's data refreshes. `initial` is the server's reading for the first paint.
 */
export function StaffAlerts({ initial, href }: { initial: AgentView; href: string | null }) {
  const a = useI18n().t.admin.shell.alerts;
  const toast = useToast();
  const router = useRouter();
  const [agent, setAgent] = useState<AgentView>(initial);
  const last = useRef<{ deposits: number; withdrawals: number; agentLow: boolean } | null>(null);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const r = await staffAlertsAction().catch(() => null);
      if (stopped || !r?.ok) return;
      setAgent(r.agent);
      const low = r.agent?.state === "ok" && r.agent.low;
      const before = last.current;
      last.current = { deposits: r.deposits, withdrawals: r.withdrawals, agentLow: low };
      // The first answer only sets the mark: what already waits is on the screen.
      if (!before) return;
      let news = false;
      if (r.deposits > before.deposits) {
        toast.info(fmt(a.newDeposits, { n: r.deposits - before.deposits }));
        news = true;
      }
      if (r.withdrawals > before.withdrawals) {
        toast.info(fmt(a.newWithdrawals, { n: r.withdrawals - before.withdrawals }));
        news = true;
      }
      if (low && !before.agentLow && r.agent?.state === "ok") {
        toast.error(fmt(a.agentLow, { left: money(r.agent.left) }));
        news = true;
      }
      if (news) {
        chime();
        router.refresh();
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 15_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [a, toast, router]);

  return <AgentCredit agent={agent} href={href} />;
}

/** The agent's credit beside the language switcher: plain while there is enough, red when low or unreadable. */
function AgentCredit({ agent, href }: { agent: AgentView; href: string | null }) {
  const a = useI18n().t.admin.shell.alerts;
  if (!agent) return null;
  const ok = agent.state === "ok";
  const bad = !ok || agent.low;
  const title = !ok ? a.agentUnknown : agent.low ? fmt(a.agentLowTitle, { left: money(agent.left) }) : fmt(a.agentTitle, { left: money(agent.left) });
  const Icon = bad ? AlertTriangle : Wallet;
  const body = (
    <>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {/* the label is read out at every width; shown from wide screens on */}
      <span className="sr-only xl:not-sr-only">{a.agent}</span>
      <span className="tnum font-semibold">{ok ? money(agent.left) : a.agentUnknownShort}</span>
      {ok && agent.low && <span className="font-medium max-sm:sr-only">{a.agentLowShort}</span>}
    </>
  );
  const cls = cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border px-2.5 text-sm whitespace-nowrap transition-colors",
    bad ? "border-danger/25 bg-danger-soft text-danger" : "border-line bg-surface text-ink-2",
    href && (bad ? "hover:brightness-[0.97]" : "hover:bg-panel hover:text-ink"),
  );
  return href ? (
    <Link href={href} title={title} className={cls}>
      {body}
    </Link>
  ) : (
    <span title={title} className={cls}>
      {body}
    </span>
  );
}
