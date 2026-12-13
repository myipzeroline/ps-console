import { AccountCell, durationText, Figures, MemberChip, RefCell, shortRef, STICKY, Times, WAIT_ROW } from "@/components/admin/money-cells";
import { CopyRef } from "@/components/admin/copy-ref";
import { Table, Td, Th } from "@/components/admin/ui";
import { WithdrawalReview } from "@/components/admin/withdrawal-review";
import { Badge, Money } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { bankName, bankShort } from "@/i18n/labels";
import { cn } from "@/lib/cn";
import type { WithdrawalsPage } from "@/server/data/money";

/**
 * The withdrawals list as a table: the withdrawal number and its member, its state, the member's account to
 * pay, how it was paid (a payment gateway with its reference, or by hand from which account with the slip),
 * the amounts, the times, and paying or refusing it right in the row.
 */
export function WithdrawalsTable({ d, t, lang }: { d: WithdrawalsPage; t: Dict; lang: Locale }) {
  const m = t.admin.ops.money;
  const wd = m.withdrawals;
  return (
    <Table minWidth={980}>
      <thead>
        <tr>
          <Th>{wd.cols.ref}</Th>
          <Th>{wd.cols.status}</Th>
          <Th>{wd.cols.to}</Th>
          <Th>{wd.cols.method}</Th>
          <Th align="right">{wd.cols.amount}</Th>
          <Th>{wd.cols.time}</Th>
          <Th align="right" className={STICKY}>
            {wd.cols.manage}
          </Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {d.rows.map((r) => {
          const waiting = r.status === "pending";
          const sending = waiting && r.payout?.inFlight;
          return (
            <tr key={r.id} className={waiting ? WAIT_ROW : undefined}>
              <Td>
                <RefCell refText={r.ref} m={m}>
                  <MemberChip
                    userId={r.userId}
                    name={r.member}
                    phone={r.phone}
                    blocked={r.blocked}
                    link={d.can.members}
                    blockedLabel={t.admin.people.member.blocked}
                  />
                </RefCell>
              </Td>
              <Td>
                <Badge tone={sending ? "brand" : waiting ? "warning" : r.status === "approved" ? "success" : "danger"}>
                  {sending ? wd.status.sending : wd.status[r.status]}
                </Badge>
                <span className="mt-1 block max-w-48 text-xs text-ink-3">
                  {waiting
                    ? fmt(m.waited, { time: durationText(d.serverNow - r.createdAt, m) })
                    : r.status === "approved" && r.doneAt
                      ? fmt(m.took, { time: durationText(r.doneAt - r.createdAt, m) })
                      : r.note}
                </span>
                {r.paidTwice && <span className="mt-1 block text-xs font-semibold text-danger">{wd.paidTwice}</span>}
              </Td>
              <Td>
                <AccountCell bankCode={r.to.bankCode} account={r.to.account} name={r.to.name} t={t} />
              </Td>
              <Td>
                {r.gateway ? (
                  <>
                    <span className="flex flex-wrap items-center gap-1.5 text-ink">
                      {fmt(wd.viaGateway, { name: r.gateway.name })}
                      {r.gateway.sandbox && <Badge tone="warning">{t.admin.ops.money.deposits.sandbox}</Badge>}
                    </span>
                    {r.gateway.txn && (
                      <span className="flex items-center gap-0.5">
                        <span className="font-mono text-xs whitespace-nowrap text-ink-2" title={r.gateway.txn}>
                          {shortRef(r.gateway.txn)}
                        </span>
                        <CopyRef text={r.gateway.txn} label={fmt(m.copy, { ref: r.gateway.txn })} />
                      </span>
                    )}
                  </>
                ) : r.method === "manual" || (r.status === "approved" && !r.gateway) ? (
                  <>
                    <span className="block text-ink">{wd.byHand}</span>
                    {r.paidFrom && (
                      <span className="block text-xs text-ink-3">{fmt(wd.from, { bank: bankShort(r.paidFrom.bankCode, t), last4: r.paidFrom.last4 })}</span>
                    )}
                    {r.transferRef && <span className="tnum block text-xs text-ink-3">{fmt(wd.ref, { ref: r.transferRef })}</span>}
                    {r.slip && (
                      <a href={`/media/${r.slip}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand hover:underline">
                        {wd.slip}
                      </a>
                    )}
                  </>
                ) : (
                  <span className="text-ink-3">-</span>
                )}
                {r.status !== "pending" && r.reviewer && <span className="block text-xs text-ink-3">{fmt(wd.by, { name: r.reviewer })}</span>}
              </Td>
              <Td align="right">
                <Figures
                  rows={[
                    { label: wd.requested, value: <Money satang={r.amount} decimals="auto" />, strong: true },
                    ...(r.paid !== null && r.paid !== r.amount ? [{ label: wd.paid, value: <Money satang={r.paid} decimals="auto" /> }] : []),
                    ...(r.fee ? [{ label: wd.fee, value: <Money satang={r.fee} decimals="auto" /> }] : []),
                  ]}
                />
              </Td>
              <Td>
                <Times
                  now={d.serverNow}
                  lang={lang}
                  rows={[
                    { label: m.created, at: r.createdAt },
                    { label: wd.paidAt, at: r.status === "approved" ? r.doneAt : null },
                  ]}
                />
              </Td>
              <Td align="right" className={cn(STICKY, waiting ? WAIT_ROW : "bg-surface")}>
                {waiting && d.can.withdraw && r.payout && (
                  <WithdrawalReview
                    id={r.id}
                    summary={{
                      member: `${r.member} ${r.phone ?? ""}`.trim(),
                      amount: r.amount,
                      account: `${bankName(r.to.bankCode, t)} ${r.to.account} · ${r.to.name}`,
                    }}
                    payFrom={d.payFrom.map((a) => ({ id: a.id, label: `${bankShort(a.bankCode, t)} ${a.last4} · ${a.accountName}` }))}
                    payout={r.payout}
                  />
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
