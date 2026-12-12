"use client";

import { Link2, XCircle } from "lucide-react";
import { useId, useState } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { useRun } from "@/components/admin/forms";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { money } from "@/domain/confirm";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime } from "@/i18n/format";
import { dismissBankNoticeAction, linkBankNoticeAction } from "@/server/actions/admin";

type Candidate = { id: number; amount: number; status: string; createdAt: number; phone: string; suggested: boolean };

const box = "h-10 rounded-control border border-line-strong bg-surface px-3 text-sm";
const ref = (id: number) => `#DP${String(id).padStart(6, "0")}`;

/**
 * Money waiting for review: match it to one of its account's deposits (credited with what really came in,
 * or only linked when staff already credited it from the slip), or close it without a deposit. A reason is
 * required for both; it goes to the audit log and to Telegram.
 */
export function BankNoticeActions({ notice, candidates }: { notice: { id: number; amount: number; linkable: boolean }; candidates: Candidate[] }) {
  const { t, lang } = useI18n();
  const p = t.admin.content.bankNotices;
  const ask = useConfirm();
  const { pending, run } = useRun();
  const [mode, setMode] = useState<"none" | "link" | "dismiss">("none");
  const [chosen, setChosen] = useState<number | null>(candidates.find((c) => c.suggested)?.id ?? candidates[0]?.id ?? null);
  const [reason, setReason] = useState("");
  const name = useId();
  const deposit = candidates.find((c) => c.id === chosen) ?? null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {notice.linkable && (
          <Button
            size="sm"
            variant={mode === "link" ? "primary" : "secondary"}
            onClick={() => setMode(mode === "link" ? "none" : "link")}
            aria-expanded={mode === "link"}
          >
            <Link2 className="size-4" aria-hidden="true" />
            {p.link}
          </Button>
        )}
        <Button size="sm" variant="dangerGhost" onClick={() => setMode(mode === "dismiss" ? "none" : "dismiss")} aria-expanded={mode === "dismiss"}>
          <XCircle className="size-4" aria-hidden="true" />
          {p.dismiss}
        </Button>
      </div>

      {mode !== "none" && (
        <form
          className="flex flex-col gap-2.5 rounded-control border border-line bg-panel p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const why = reason.trim();
            if (mode === "link") {
              if (!deposit) return;
              const credits = deposit.status !== "approved";
              const answer = await ask({
                title: p.confirmLink,
                tone: "danger",
                details: [
                  [p.amount, money(notice.amount)],
                  [p.deposit, `${ref(deposit.id)} · ${money(deposit.amount)} · ${deposit.phone}`],
                  [p.credit, credits ? money(notice.amount) : p.noCredit],
                  [p.reason, why || "-"],
                ],
                note: p.confirmLinkNote,
                confirmLabel: p.link,
              });
              if (answer.ok)
                run(
                  () => linkBankNoticeAction(notice.id, deposit.id, why),
                  () => setMode("none"),
                );
              return;
            }
            const answer = await ask({
              title: p.confirmDismiss,
              tone: "danger",
              details: [
                [p.amount, money(notice.amount)],
                [p.reason, why || "-"],
              ],
              confirmLabel: p.dismiss,
            });
            if (answer.ok)
              run(
                () => dismissBankNoticeAction(notice.id, why),
                () => setMode("none"),
              );
          }}
        >
          {mode === "link" &&
            (candidates.length === 0 ? (
              <p className="text-sm text-ink-3">{p.noCandidates}</p>
            ) : (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-xs font-semibold text-ink-2">{p.candidates}</legend>
                {candidates.map((c) => (
                  <label
                    key={c.id}
                    className={`flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-control border bg-surface px-3 py-2 text-sm ${chosen === c.id ? "border-brand" : "border-line"}`}
                  >
                    <input type="radio" name={name} checked={chosen === c.id} onChange={() => setChosen(c.id)} className="size-4 accent-[var(--color-brand)]" />
                    <span className="tnum font-semibold">{ref(c.id)}</span>
                    <span className="tnum">{money(c.amount)}</span>
                    <span className="tnum text-ink-2">{c.phone}</span>
                    <Badge tone={c.status === "approved" ? "success" : c.status === "awaiting" || c.status === "pending" ? "brand" : "neutral"}>
                      {p.depositStatus[c.status as keyof typeof p.depositStatus] ?? c.status}
                    </Badge>
                    <span className="tnum text-xs text-ink-3">{formatDateTime(c.createdAt, lang)}</span>
                    {c.suggested && <Badge tone="gold">{p.suggested}</Badge>}
                    {c.amount !== notice.amount && c.status !== "approved" && (
                      <span className="basis-full text-xs text-warning">{fmt(p.amountDiffers, { asked: money(c.amount), paid: money(notice.amount) })}</span>
                    )}
                  </label>
                ))}
              </fieldset>
            ))}
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-ink-2">{p.reason}</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 200))}
              required
              minLength={3}
              placeholder={mode === "link" ? p.linkPlaceholder : p.dismissPlaceholder}
              className={box}
            />
          </label>
          <Button
            type="submit"
            size="sm"
            variant={mode === "link" ? "primary" : "danger"}
            loading={pending}
            disabled={reason.trim().length < 3 || (mode === "link" && !deposit)}
            className="self-start"
          >
            {mode === "link" ? p.link : p.dismiss}
          </Button>
        </form>
      )}
    </div>
  );
}
