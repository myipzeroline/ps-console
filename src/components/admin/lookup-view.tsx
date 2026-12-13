import Link from "next/link";
import { Search } from "lucide-react";
import { Table, Td, Th } from "@/components/admin/ui";
import { Badge, Card, Money, type BadgeTone } from "@/components/ui/primitives";
import { requestRef } from "@/domain/reference";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDateTime } from "@/i18n/format";
import type { Lookup } from "@/server/data/lookup";

const TRANSFER_TONE: Record<string, BadgeTone> = { pending: "warning", unknown: "warning", done: "success", failed: "danger", returned: "outline" };
const DEPOSIT_TONE: Record<string, BadgeTone> = { awaiting: "brand", pending: "warning", approved: "success", rejected: "danger", expired: "neutral" };
const WITHDRAWAL_TONE: Record<string, BadgeTone> = { pending: "warning", approved: "success", rejected: "danger" };

/** The lookup's search box and what the reference stands for (see lookupReference). */
export function LookupView({ found, t, lang }: { found: Lookup; t: Dict; lang: Locale }) {
  const lk = t.admin.ops.lookup;
  const nothing = found.transfers.length + found.deposits.length + found.withdrawals.length + found.ledger.length === 0;
  return (
    <div className="flex flex-col gap-6">
      <form method="get" role="search" className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 focus-within:border-brand">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
          <span className="sr-only">{lk.label}</span>
          <input key={found.query} name="q" defaultValue={found.query} placeholder={lk.placeholder} maxLength={80} autoComplete="off" spellCheck={false} className="tnum h-10 min-w-0 flex-1 bg-transparent font-mono text-sm outline-none" />
        </label>
        <button type="submit" className="h-10 rounded-control bg-ink px-5 text-sm font-semibold text-white">
          {lk.search}
        </button>
        <p className="w-full text-xs text-ink-3">{lk.hint}</p>
      </form>

      {found.query && nothing && (
        <Card className="px-4 py-10 text-center text-sm text-ink-2">{fmt(lk.none, { q: found.query })}</Card>
      )}

      {found.transfers.map((x) => (
        <Record key={`t${x.id}`} title={lk.transfer} badge={<Badge tone={TRANSFER_TONE[x.status] ?? "outline"}>{t.admin.content.games.status[x.status as keyof Dict["admin"]["content"]["games"]["status"]] ?? x.status}</Badge>}>
          <Fact label={lk.reference} wide>
            <span className="font-mono text-xs break-all">{x.order_id}</span>
          </Fact>
          <Fact label={lk.member}>
            <Who found={found} id={x.user_id} name={x.name} phone={x.phone} />
          </Fact>
          <Fact label={lk.amount}>
            <Money satang={Math.abs(x.amount)} />
          </Fact>
          <Fact label={lk.direction}>{x.amount >= 0 ? lk.intoGame : lk.outOfGame}</Fact>
          <Fact label={lk.reason}>{t.admin.content.games.reasons[x.reason as keyof Dict["admin"]["content"]["games"]["reasons"]] ?? x.reason}</Fact>
          <Fact label={lk.gameUser}>
            <span className="font-mono text-xs">{x.username}</span>
          </Fact>
          {x.ref && (
            <Fact label={lk.source}>
              {x.ref.toUpperCase() === found.query.toUpperCase() ? (
                <span className="font-mono text-xs">{x.ref}</span>
              ) : (
                <Link href={`/lookup?q=${encodeURIComponent(x.ref)}`} className="font-mono text-xs text-brand hover:underline">
                  {x.ref}
                </Link>
              )}
            </Fact>
          )}
          <Fact label={lk.created}>{formatDateTime(x.created_at, lang)}</Fact>
          <Fact label={lk.finished}>{x.finished_at ? formatDateTime(x.finished_at, lang) : "-"}</Fact>
          {(x.message || x.code !== null) && (
            <Fact label={lk.answer}>
              {[x.code !== null ? `#${x.code}` : null, x.message].filter(Boolean).join(" · ")}
            </Fact>
          )}
          {x.staff && <Fact label={lk.staff}>{x.staff}</Fact>}
        </Record>
      ))}

      {found.deposits.map((d) => (
        <Record key={`d${d.id}`} title={fmt(lk.deposit, { ref: requestRef("DP", d.id) })} badge={<Badge tone={DEPOSIT_TONE[d.status] ?? "outline"}>{lk.depositStatus[d.status as keyof typeof lk.depositStatus] ?? d.status}</Badge>}>
          <Fact label={lk.member}>
            <Who found={found} id={d.user_id} name={d.name} phone={d.phone} />
          </Fact>
          <Fact label={lk.amount}>
            <Money satang={d.amount} />
          </Fact>
          <Fact label={lk.method}>{d.method === "gateway" ? `${lk.viaGateway}${d.gateway ? ` · ${d.gateway}` : ""}` : lk.viaBank}</Fact>
          {d.gateway_status && <Fact label={lk.gatewayStatus}>{d.gateway_status}</Fact>}
          {d.gateway_ref && (
            <Fact label={lk.reference} wide>
              <span className="font-mono text-xs break-all">{d.gateway_ref}</span>
            </Fact>
          )}
          {d.gateway_txn_id && (
            <Fact label={lk.gatewayTxn}>
              <span className="font-mono text-xs break-all">{d.gateway_txn_id}</span>
            </Fact>
          )}
          <Fact label={lk.created}>{formatDateTime(d.created_at, lang)}</Fact>
          <Fact label={lk.reviewed}>{d.reviewed_at ? formatDateTime(d.reviewed_at, lang) : "-"}</Fact>
          {d.note && (
            <Fact label={lk.note} wide>
              {d.note}
            </Fact>
          )}
        </Record>
      ))}

      {found.withdrawals.map((w) => (
        <Record
          key={`w${w.id}`}
          title={fmt(lk.withdrawal, { ref: requestRef("WD", w.id) })}
          badge={<Badge tone={WITHDRAWAL_TONE[w.status] ?? "outline"}>{lk.withdrawalStatus[w.status as keyof typeof lk.withdrawalStatus] ?? w.status}</Badge>}
        >
          <Fact label={lk.member}>
            <Who found={found} id={w.user_id} name={w.name} phone={w.phone} />
          </Fact>
          <Fact label={lk.amount}>
            <Money satang={w.amount} />
          </Fact>
          {w.payout_method && <Fact label={lk.paidBy}>{w.payout_method === "gateway" ? `${lk.viaGateway}${w.gateway ? ` · ${w.gateway}` : ""}` : lk.byStaff}</Fact>}
          {w.payout_status && <Fact label={lk.gatewayStatus}>{w.payout_status}</Fact>}
          {w.payout_ref && (
            <Fact label={lk.reference} wide>
              <span className="font-mono text-xs break-all">{w.payout_ref}</span>
            </Fact>
          )}
          <Fact label={lk.created}>{formatDateTime(w.created_at, lang)}</Fact>
          <Fact label={lk.reviewed}>{w.reviewed_at ? formatDateTime(w.reviewed_at, lang) : "-"}</Fact>
          {w.note && (
            <Fact label={lk.note} wide>
              {w.note}
            </Fact>
          )}
        </Record>
      ))}

      {found.ledger.length > 0 && <LedgerRows found={found} t={t} lang={lang} />}
    </div>
  );
}

function Record({ title, badge, children }: { title: string; badge: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-ink">{title}</h2>
        {badge}
      </div>
      <dl className="grid grid-flow-row-dense grid-cols-2 gap-x-6 gap-y-3 text-sm xl:grid-cols-4">{children}</dl>
    </section>
  );
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
    </div>
  );
}

function Who({ found, id, name, phone }: { found: Lookup; id: number; name: string; phone: string | null }) {
  const body = (
    <>
      <span className="block">{name || "-"}</span>
      <span className="tnum block text-xs text-ink-3">{phone ?? "-"}</span>
    </>
  );
  return found.members ? (
    <Link href={`/members/${id}`} className="hover:text-brand">
      {body}
    </Link>
  ) : (
    body
  );
}

function LedgerRows({ found, t, lang }: { found: Lookup; t: Dict; lang: Locale }) {
  const l = t.admin.ops.ledger;
  return (
    <section aria-labelledby="lookup-ledger" className="flex flex-col gap-2">
      <h2 id="lookup-ledger" className="font-semibold text-ink">
        {t.admin.ops.lookup.ledger}
      </h2>
      <Table minWidth={800}>
        <thead>
          <tr>
            <Th>{l.time}</Th>
            <Th>{l.member}</Th>
            <Th>{l.type}</Th>
            <Th align="right">{l.amount}</Th>
            <Th align="right">{l.after}</Th>
            <Th>{l.note}</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {found.ledger.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap">{formatDateTime(r.created_at, lang)}</Td>
              <Td>
                <Who found={found} id={r.user_id} name={r.name} phone={r.phone} />
              </Td>
              <Td>
                <span className="block">{t.ledger.tx[r.type as keyof Dict["ledger"]["tx"]] ?? r.type}</span>
                <span className="block text-xs text-ink-3">{l.wallets[r.wallet as keyof typeof l.wallets] ?? r.wallet}</span>
              </Td>
              <Td align="right">
                <Money satang={r.amount} sign className={r.amount < 0 ? "text-danger" : "text-success"} />
              </Td>
              <Td align="right">
                <Money satang={r.balance_after} />
              </Td>
              <Td className="text-xs text-ink-2">
                {r.note && <span className="block">{r.note}</span>}
                {r.staff && <span className="block text-ink-3">{r.staff}</span>}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}
