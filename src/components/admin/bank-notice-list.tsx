import { BankNoticeActions } from "@/components/admin/bank-notices";
import { BankLogo } from "@/components/admin/bank-logo";
import { Badge, Card, Money, type BadgeTone } from "@/components/ui/primitives";
import type { Dict } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { formatDateTime } from "@/i18n/format";
import type { BankNoticesPage } from "@/server/data/bank-notices";

type Notice = BankNoticesPage["notices"][number];
type Words = Dict["admin"]["content"]["bankNotices"];

const ref = (id: number) => `#DP${String(id).padStart(6, "0")}`;

/** The notices of one tab: the money, where it went, what became of it, and for money to review, staff's tools. */
export function BankNoticeList({ notices, canLink, empty, lang, p }: { notices: Notice[]; canLink: boolean; empty: string; lang: Locale; p: Words }) {
  const status = (n: Notice): [BadgeTone, string] => {
    if (n.status === "matched") return ["success", `${p.status.matched} · ${p.by[n.matchedBy as keyof typeof p.by] ?? n.matchedBy ?? ""}`];
    if (n.status === "review") return ["warning", p.status.review];
    if (n.status === "new") return ["brand", p.status.new];
    if (n.handler) return ["neutral", p.status.dismissed];
    return ["neutral", p.kinds[(n.reason === "duplicate" ? "duplicate" : n.kind) as keyof typeof p.kinds] ?? p.status.ignored];
  };

  return (
    <>
      {notices.length === 0 ? (
        <Card className="px-4 py-8 text-center text-sm text-ink-3">{empty}</Card>
      ) : (
        <Card className="divide-y divide-line">
          {notices.map((n) => {
            const [tone, label] = status(n);
            return (
              <article key={n.id} className="flex flex-col gap-2.5 px-4 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <BankLogo code={n.account?.bankCode ?? n.source} size={36} className="mt-0.5" />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
                        {n.amount !== null ? <Money satang={n.amount} className="text-lg" /> : <span className="text-ink-3">-</span>}
                        {n.hint && (
                          <span className="text-sm font-normal text-ink-2">
                            {p.toAccount} <span className="tnum">{n.hint}</span>
                            {n.account?.name ? ` · ${n.account.name}` : ""}
                          </span>
                        )}
                      </p>
                      <p className="tnum text-xs text-ink-3">
                        {n.bankAt !== null ? `${p.bankTime} ${formatDateTime(n.bankAt, lang)} · ` : ""}
                        {p.received} {formatDateTime(n.receivedAt, lang)}
                      </p>
                      {n.from && (
                        <p className="text-xs text-ink-2">
                          {p.from} {n.from}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <Badge tone={tone}>{label}</Badge>
                    {n.depositId !== null && <span className="tnum text-sm font-medium">{ref(n.depositId)}</span>}
                    {n.handler && (
                      <p className="max-w-72 text-xs text-ink-3">
                        {n.handler}
                        {n.handledNote ? `: ${n.handledNote}` : ""}
                      </p>
                    )}
                  </div>
                </div>
                {n.status === "review" && n.reason && <p className="text-sm text-warning">{p.reasons[n.reason as keyof typeof p.reasons] ?? n.reason}</p>}
                {n.status === "review" && canLink && n.amount !== null && (
                  <BankNoticeActions notice={{ id: n.id, amount: n.amount, linkable: n.kind === "incoming" && n.account !== null }} candidates={n.candidates} />
                )}
                {n.text && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-ink-3">{p.showText}</summary>
                    <pre className="mt-1.5 rounded-control bg-panel p-2.5 font-sans whitespace-pre-wrap text-ink-2">{n.text}</pre>
                  </details>
                )}
              </article>
            );
          })}
        </Card>
      )}
    </>
  );
}
