"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps a dashboard current: fresh figures every minute while the page is in view (and at once on coming
 * back to it). The page keeps its current render until the new one arrives, so nothing jumps.
 */
export function LiveRefresh({ label, everyMs = 60_000 }: { label: string; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(tick, everyMs);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > everyMs) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, everyMs]);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-40 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-success" />
      </span>
      {label}
    </span>
  );
}
