import Link from "next/link";
import { Suspense } from "react";
import { RecheckTransfersButton } from "@/components/admin/game-account";
import { Figure, Table, Td, Th } from "@/components/admin/ui";
import { Badge, Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { dayStartMs } from "@/core/rules/time";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDate, formatDateTime, formatNumber } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminGame } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.games.title);

export default async function AdminGamePage() {
  const ga = (await getI18n()).t.admin.content.games;
  return (
    <>
      <PageHeader title={ga.title} description={ga.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <GameBody />
      </Suspense>
    </>
  );
}

type Data = Awaited<ReturnType<typeof getAdminGame>>;
type Transfer = Data["recent"][number];

/** Credits as pussy888 shows them: hundredths in, "1,234.50" out. */
const credits = (hundredths: number) => (hundredths / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_TONE = { pending: "warning", unknown: "warning", done: "success", failed: "danger", returned: "outline" } as const;

async function GameBody() {
  const [data, { lang, t }] = await Promise.all([getAdminGame(), getI18n()]);
  const ga = t.admin.content.games;
  return (
    <div className="flex flex-col gap-8">
      <section aria-label={ga.connection} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3">
        <div className="mr-auto text-sm">
          <p className={data.configured ? "font-medium" : "font-medium text-warning"}>
            {data.configured ? fmt(ga.ready, { agent: data.agentName ?? "-", host: data.apiUrl ?? "-" }) : ga.missing}
          </p>
          {data.bahtPerCredit && <p className="text-ink-2">{fmt(ga.rate, { baht: data.bahtPerCredit, credits: formatNumber(100 / data.bahtPerCredit) })}</p>}
          {data.agent && !data.agent.ok && <p className="text-danger">{fmt(ga.agentError, { error: data.agent.error })}</p>}
          {!data.secretReady && <p className="text-warning">{ga.secretMissing}</p>}
        </div>
      </section>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Figure label={ga.agentCredit} hint={data.agent?.ok ? <>{fmt(ga.agentCredits, { n: credits(data.agent.credits) })} · {ga.agentHint}</> : ga.agentHint}>
          {data.agent?.ok ? <Money satang={data.agent.balance} /> : "-"}
        </Figure>
        <Figure label={ga.accounts}>{fmt(ga.accountsLine, { n: formatNumber(data.accounts.total), locked: formatNumber(data.accounts.disabled) })}</Figure>
        <Figure label={ga.todayIn} hint={<>{ga.todayOut} <Money satang={data.today.out} decimals="auto" /></>}>
          <Money satang={data.today.into} decimals="auto" />
        </Figure>
        <Figure label={ga.sync}>
          <span className="text-base">{data.sync ? fmt(ga.syncLine, { time: formatDateTime(data.sync.at, lang), n: formatNumber(data.sync.players) }) : ga.syncNever}</span>
        </Figure>
      </dl>

      <section aria-labelledby="game-open">
        <SectionTitle id="game-open" action={<RecheckTransfersButton disabled={!data.configured || data.open.length === 0} />}>
          {ga.open}
        </SectionTitle>
        <p className="-mt-2 mb-3 text-sm text-ink-2">{ga.openHint}</p>
        <TransferTable rows={data.open} t={t} lang={lang} empty={ga.noOpen} showChecks />
      </section>

      <section aria-labelledby="game-recent">
        <SectionTitle id="game-recent">{ga.recent}</SectionTitle>
        <TransferTable rows={data.recent} t={t} lang={lang} empty={ga.noRecent} />
      </section>

      <section aria-labelledby="game-daily">
        <SectionTitle id="game-daily">{ga.daily}</SectionTitle>
        <p className="-mt-2 mb-3 text-sm text-ink-2">{ga.dailyHint}</p>
        <Table minWidth={480}>
          <thead>
            <tr>
              <Th>{ga.cols.day}</Th>
              <Th align="right">{ga.cols.players}</Th>
              <Th align="right">{ga.cols.bets}</Th>
              <Th align="right">{ga.cols.result}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.daily.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-ink-3">
                  {ga.noDaily}
                </td>
              </tr>
            )}
            {data.daily.map((d) => (
              <tr key={d.day}>
                <Td>{formatDate(dayStartMs(d.day), lang)}</Td>
                <Td align="right" className="tnum">
                  {formatNumber(d.players)}
                </Td>
                <Td align="right">
                  <Money satang={d.bets} decimals="auto" />
                </Td>
                <Td align="right">
                  <Money satang={d.houseWin} sign decimals="auto" className={d.houseWin < 0 ? "text-danger" : d.houseWin > 0 ? "text-success" : ""} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>
    </div>
  );
}

function TransferTable({ rows, t, lang, empty, showChecks = false }: { rows: Transfer[]; t: Dict; lang: Parameters<typeof formatDateTime>[1]; empty: string; showChecks?: boolean }) {
  const ga = t.admin.content.games;
  const reasons: Record<string, string> = ga.reasons;
  return (
    <Table minWidth={860}>
      <thead>
        <tr>
          <Th>{ga.cols.at}</Th>
          <Th>{ga.cols.member}</Th>
          <Th>{ga.cols.reason}</Th>
          <Th align="right">{ga.cols.amount}</Th>
          <Th>{ga.cols.status}</Th>
          <Th>{ga.cols.message}</Th>
          {showChecks && <Th align="right">{ga.cols.checks}</Th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.length === 0 && (
          <tr>
            <td colSpan={showChecks ? 7 : 6} className="px-3 py-6 text-center text-ink-3">
              {empty}
            </td>
          </tr>
        )}
        {rows.map((r) => (
          <tr key={r.id} className="align-top">
            <Td>
              <span className="tnum block whitespace-nowrap">{formatDateTime(r.createdAt, lang)}</span>
              <span className="block font-mono text-xs text-ink-3">{r.orderId}</span>
            </Td>
            <Td>
              <Link href={`/members/${r.userId}`} className="block font-medium hover:text-brand">
                {r.name || r.phone || "-"}
              </Link>
              <span className="block font-mono text-xs text-ink-3">{r.username}</span>
            </Td>
            <Td>
              {reasons[r.reason] ?? r.reason}
              {r.staff && <span className="block text-xs text-ink-3">{r.staff}</span>}
            </Td>
            <Td align="right">
              <Money satang={r.amount} sign decimals="auto" className={r.amount > 0 ? "font-semibold text-success" : "font-semibold"} />
            </Td>
            <Td>
              <Badge tone={STATUS_TONE[r.status]}>{ga.status[r.status]}</Badge>
            </Td>
            <Td className="max-w-[260px] break-words text-xs text-ink-2">{r.status === "done" ? "" : (r.message ?? "")}</Td>
            {showChecks && (
              <Td align="right" className="tnum">
                {r.checks}
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
