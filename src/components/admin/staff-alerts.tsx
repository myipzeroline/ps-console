"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { money } from "@/domain/confirm";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { staffAlertsAction } from "@/server/actions/admin";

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
 * Finance staff hear and see new deposits and withdrawals, and a low pussy888 agent credit, without
 * reloading: every 15 seconds while the tab is in view, then the page's data refreshes.
 */
export function StaffAlerts() {
  const a = useI18n().t.admin.shell.alerts;
  const toast = useToast();
  const router = useRouter();
  const last = useRef<{ deposits: number; withdrawals: number; agentLow: boolean } | null>(null);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const r = await staffAlertsAction().catch(() => null);
      if (stopped || !r?.ok) return;
      const before = last.current;
      last.current = { deposits: r.deposits, withdrawals: r.withdrawals, agentLow: r.agentLow };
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
      if (r.agentLow && !before.agentLow && r.agent !== null) {
        toast.error(fmt(a.agentLow, { left: money(r.agent) }));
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

  return null;
}
