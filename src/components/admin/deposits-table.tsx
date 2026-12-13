import { BankNoticeActions } from "@/components/admin/bank-notices";
import { ReviewButtons } from "@/components/admin/forms";
import { AccountCell, durationText, Figures, MemberChip, RefCell, shortRef, STICKY, Times, WAIT_ROW } from "@/components/admin/money-cells";
import { Table, Td, Th } from "@/components/admin/ui";
import { CopyRef } from "@/components/admin/copy-ref";
import { Badge, Money, type BadgeTone } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { bankShort } from "@/i18n/labels";
import { cn } from "@/lib/cn";
import type { DepositListRow, DepositsPage } from "@/server/data/money";

const STATUS_TONE: Record<string, BadgeTone> = { awaiting: "neutral", pending: "warning", approved: "success", rejected: "danger", expired: "outline" };

/**
 * The deposits list as a table, like a payments console: the deposit number and its member, its state and
 * how long crediting took, how the money came (QR, matched from LINE, a slip) with its references, who paid
 * from which account, which of the website's accounts took it, the amounts, the times, and what staff can do.
 * Money in from LINE that no deposit took has a row of its own, to match or close.
 */
export function DepositsTable({ d, t, lang }: { d: DepositsPage; t: Dict; lang: Locale }) {
  const dp = t.admin.ops.money.deposits;
  return (
    <Table minWidth={1040}>
      <thead>
        <tr>
          <Th>{dp.cols.ref}</Th>
          <Th>{dp.cols.status}</Th>
          <Th>{dp.cols.channel}</Th>
          <Th>{dp.cols.payer}</Th>
          <Th>{dp.cols.to}</Th>
          <Th align="right">{dp.cols.amount}</Th>
          <Th>{dp.cols.time}</Th>
          <Th align="right" className={STICKY}>
            {dp.cols.manage}
          </Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {d.rows.map((r) =>
          r.kind === "deposit" ? <DepositRow key={`d${r.id}`} r={r} d={d} t={t} lang={lang} /> : <NoticeRow key={`n${r.id}`} r={r} d={d} t={t} lang={lang} />,
        )}
      </tbody>
    </Table>
  );
}

type Deposit = Extract<DepositListRow, { kind: "deposit" }>;
type Notice = Extract<DepositListRow, { kind: "notice" }>;

function DepositRow({ r, d, t, lang }: { r: Deposit; d: DepositsPage; t: Dict; lang: Locale }) {
  const m = t.admin.ops.money;
  const dp = m.deposits;
  const waiting = r.status === "pending";
  return (
    <tr className={waiting ? WAIT_ROW : undefined}>
      <Td>
        <RefCell refText={r.ref} m={m}>
          <MemberChip userId={r.userId} name={r.member} phone={r.phone} blocked={r.blocked} link={d.can.members} blockedLabel={t.admin.people.member.blocked} />
        </RefCell>
      </Td>
      <Td>
        <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>{dp.status[r.status]}</Badge>
        <span className="mt-1 block text-xs text-ink-3">
          {r.creditedAt !== null
            ? fmt(m.took, { time: durationText(r.creditedAt - r.createdAt, m) })
            : r.status === "pending" || r.status === "awaiting"
              ? fmt(m.waited, { time: durationText(d.serverNow - r.createdAt, m) })
              : r.note}
        </span>
      </Td>
      <Td>
        <span className="block text-ink">{dp.channel[r.channel]}</span>
        {r.channel === "qr" && r.txn && (
          <span className="flex items-center gap-0.5">
            <span className="font-mono text-xs whitespace-nowrap text-ink-2" title={r.txn}>
              {shortRef(r.txn)}
            </span>
            <CopyRef text={r.txn} label={fmt(m.copy, { ref: r.txn })} />
          </span>
        )}
        {r.channel === "bank" &&
          (r.slip ? (
            <a href={`/media/${r.slip}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand hover:underline">
              {dp.slip}
            </a>
          ) : (
            <span className="block text-xs text-ink-3">{dp.noSlip}</span>
          ))}
        {r.status === "approved" && <span className="block text-xs text-ink-3">{r.reviewer ? fmt(dp.by, { name: r.reviewer }) : dp.auto}</span>}
      </Td>
      <Td>
        {r.payer ? (
          <span className="block">
            <span className="block font-medium text-ink uppercase">{r.payer.name ?? "-"}</span>
            <span className="tnum block text-xs text-ink-3">{[r.payer.account, r.payer.bank].filter(Boolean).join(" · ")}</span>
          </span>
        ) : (
          <AccountCell bankCode={r.memberBank.code} account={r.memberBank.account} name={r.memberBank.name} t={t} caption={dp.memberBank} />
        )}
      </Td>
      <Td>
        {r.to?.kind === "bank" ? (
          <AccountCell bankCode={r.to.bankCode} account={`··${r.to.last4}`} name={r.to.name} t={t} />
        ) : r.to?.kind === "gateway" ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-ink">{r.to.name}</span>
            {r.to.sandbox && <Badge tone="warning">{dp.sandbox}</Badge>}
          </span>
        ) : (
          <span className="text-ink-3">-</span>
        )}
      </Td>
      <Td align="right">
        <Figures
          rows={[
            { label: dp.requested, value: <Money satang={r.amount} decimals="auto" />, strong: true },
            ...(r.received !== null ? [{ label: dp.received, value: <Money satang={r.received} decimals="auto" /> }] : []),
            ...(r.bonus > 0 ? [{ label: dp.bonus, value: <Money satang={r.bonus} decimals="auto" /> }] : []),
          ]}
        />
      </Td>
      <Td>
        <Times
          now={d.serverNow}
          lang={lang}
          rows={[
            { label: m.created, at: r.createdAt },
            { label: m.received, at: r.creditedAt ?? r.receivedAt },
          ]}
        />
      </Td>
      <Td align="right" className={cn(STICKY, waiting ? WAIT_ROW : "bg-surface")}>
        {waiting && d.can.deposit && (
          <ReviewButtons
            kind="deposit"
            id={r.id}
            summary={{
              member: `${r.member} ${r.phone ?? ""}`.trim(),
              amount: r.amount,
              account: `${bankShort(r.memberBank.code, t)} ${r.memberBank.account ?? ""}`.trim(),
            }}
          />
        )}
      </Td>
    </tr>
  );
}

function NoticeRow({ r, d, t, lang }: { r: Notice; d: DepositsPage; t: Dict; lang: Locale }) {
  const m = t.admin.ops.money;
  const dp = m.deposits;
  const bn = t.admin.content.bankNotices;
  const waiting = r.status === "review";
  const act = waiting && d.can.deposit && r.amount !== null;
  return (
    <>
      <tr className={waiting ? WAIT_ROW : undefined}>
        <Td>
          <span className="font-mono text-sm text-ink-3">-</span>
          <span className="mt-1 block">
            <Badge tone={waiting ? "warning" : "outline"}>{dp.unmatched}</Badge>
          </span>
        </Td>
        <Td>
          <Badge tone={waiting ? "warning" : "outline"}>{waiting ? dp.noticeStatus.review : dp.noticeStatus.ignored}</Badge>
          <span className="mt-1 block max-w-48 text-xs text-ink-3">
            {waiting
              ? r.reason
                ? (bn.reasons[r.reason as keyof typeof bn.reasons] ?? r.reason)
                : null
              : [r.handledNote, r.handler].filter(Boolean).join(" · ")}
          </span>
        </Td>
        <Td>
          <span className="block text-ink">{dp.channel.notice}</span>
          <span className="block text-xs text-ink-3">{bankShort(r.source, t)}</span>
        </Td>
        <Td>
          {r.payer ? (
            <span className="block">
              <span className="block font-medium text-ink uppercase">{r.payer.name ?? "-"}</span>
              <span className="tnum block text-xs text-ink-3">{[r.payer.account, r.payer.bank].filter(Boolean).join(" · ")}</span>
            </span>
          ) : (
            <span className="text-ink-3">-</span>
          )}
        </Td>
        <Td>{r.to ? <AccountCell bankCode={r.to.bankCode} account={`··${r.to.last4}`} name={r.to.name} t={t} /> : <span className="text-ink-3">-</span>}</Td>
        <Td align="right">
          <Figures rows={[{ label: dp.received, value: r.amount === null ? "-" : <Money satang={r.amount} decimals="auto" />, strong: true }]} />
        </Td>
        <Td>
          <Times
            now={d.serverNow}
            lang={lang}
            rows={[
              { label: m.received, at: r.receivedAt },
              { label: dp.bankTime, at: r.bankAt },
            ]}
          />
        </Td>
        <Td align="right" className={cn(STICKY, waiting ? WAIT_ROW : "bg-surface")} />
      </tr>
      {/* Matching or closing it gets the whole width under its row: the list of deposits it could be needs room. */}
      {act && (
        <tr className={cn(WAIT_ROW, "border-t-0!")}>
          <td colSpan={8} className="px-3 pt-0 pb-3">
            <div className="max-w-2xl">
              <BankNoticeActions notice={{ id: r.id, amount: r.amount!, linkable: r.to !== null }} candidates={r.candidates} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
