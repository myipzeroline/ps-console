import Link from "next/link";
import type { ReactNode } from "react";
import { BankLogo } from "@/components/admin/bank-logo";
import { CopyRef } from "@/components/admin/copy-ref";
import { Badge } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { dayKey } from "@/core/rules/time";
import { fmt, formatClock, formatDateTime } from "@/i18n/format";
import { bankShort } from "@/i18n/labels";

/* The cells the deposits and withdrawals lists share. */

type Words = Dict["admin"]["ops"]["money"];

/** "38 วินาที", "1 นาที 25 วินาที", "2 ชม. 5 นาที", "3 วัน" */
export function durationText(ms: number, m: Words): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return fmt(m.seconds, { n: s });
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return s % 60 ? fmt(m.minSec, { m: minutes, s: s % 60 }) : fmt(m.minutes, { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fmt(m.hours, { h: hours, m: minutes % 60 });
  return fmt(m.days, { n: Math.floor(hours / 24) });
}

/** The list number (opening its full record), a copy button, and the member it belongs to. */
export function RefCell({ refText, m, children }: { refText: string; m: Words; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex items-center gap-0.5">
        <Link href={`/lookup?q=${refText}`} className="font-mono text-sm font-semibold text-brand underline-offset-4 hover:underline">
          {refText}
        </Link>
        <CopyRef text={refText} label={fmt(m.copy, { ref: refText })} />
      </span>
      {children}
    </div>
  );
}

/** The member as a chip with their name (opening their page for staff who may), a warning when blocked, and their phone under it. */
export function MemberChip({
  userId,
  name,
  phone,
  blocked,
  link,
  blockedLabel,
}: {
  userId: number;
  name: string;
  phone: string | null;
  blocked: boolean;
  link: boolean;
  blockedLabel: string;
}) {
  const chip = "inline-flex max-w-44 items-center rounded-full bg-panel px-2.5 py-0.5 text-xs font-medium text-ink";
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="flex flex-wrap items-center gap-1">
        {link ? (
          <Link href={`/members/${userId}`} className={`${chip} hover:bg-line`}>
            <span className="truncate">{name || phone || "-"}</span>
          </Link>
        ) : (
          <span className={chip}>
            <span className="truncate">{name || phone || "-"}</span>
          </span>
        )}
        {/* On the blocklist: check before crediting or paying anything. */}
        {blocked && <Badge tone="danger">{blockedLabel}</Badge>}
      </span>
      {name && phone && <span className="tnum pl-1 text-xs text-ink-3">{phone}</span>}
    </span>
  );
}

/** A bank account: logo, short bank name, the account (as the viewer may see it) and whose it is. */
export function AccountCell({
  bankCode,
  account,
  name,
  t,
  caption,
}: {
  bankCode: string | null;
  account: string | null;
  name: string | null;
  t: Dict;
  caption?: string;
}) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <BankLogo code={bankCode} size={22} className="mt-0.5 rounded-full" />
      <span className="min-w-0">
        <span className="block truncate text-ink">
          {bankShort(bankCode, t)} {account && <span className="tnum text-ink-2">{account}</span>}
        </span>
        {name && <span className="block truncate text-xs text-ink-3">{name}</span>}
        {caption && <span className="block text-xs text-ink-3">{caption}</span>}
      </span>
    </span>
  );
}

/** Labelled figures, right-aligned: "ขอ ฿500 / เข้าจริง ฿500". */
export function Figures({ rows }: { rows: { label: string; value: ReactNode; strong?: boolean }[] }) {
  return (
    <dl className="ml-auto grid w-max grid-cols-[auto_auto] items-baseline gap-x-2.5 gap-y-0.5 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-right text-xs text-ink-3">{r.label}</dt>
          <dd className={r.strong ? "tnum text-right font-semibold text-ink" : "tnum text-right text-ink-2"}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Labelled times: "สร้าง 20:27 / รับ 20:28" today, with the date on other days. */
export function Times({ rows, now, lang }: { rows: { label: string; at: number | null }[]; now: number; lang: Locale }) {
  return (
    <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-2.5 gap-y-0.5 text-sm">
      {rows
        .filter((r) => r.at !== null)
        .map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-xs text-ink-3">{r.label}</dt>
            <dd className="tnum whitespace-nowrap text-ink-2">{dayKey(r.at!) === dayKey(now) ? formatClock(r.at!) : formatDateTime(r.at!, lang)}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A long reference shortened in the middle ("1797…636621"); the copy button beside it copies it whole. */
export const shortRef = (ref: string) => (ref.length > 14 ? `${ref.slice(0, 4)}…${ref.slice(-6)}` : ref);

/**
 * The actions column stays at the right edge while a wide list scrolls sideways, on the row's own background
 * (`waiting`: the yellow of a row that waits, made opaque so nothing shows through).
 */
export const STICKY = "sticky right-0 z-[1] border-l border-line";
export const WAIT_ROW = "bg-[color-mix(in_oklab,var(--color-gold-soft)_60%,var(--color-surface))]";
