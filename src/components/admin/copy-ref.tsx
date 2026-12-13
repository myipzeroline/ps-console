"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

/** A small copy button beside a reference number in a table: copies it and says so. */
export function CopyRef({ text, label, className }: { text: string; label: string; className?: string }) {
  const toast = useToast();
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
          toast.success(t.common.copied);
        } catch {
          toast.error(t.common.copyFailed);
        }
      }}
      className={cn("inline-grid size-7 shrink-0 place-items-center rounded-control text-ink-3 transition-colors hover:bg-panel hover:text-ink", className)}
    >
      {done ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </button>
  );
}
