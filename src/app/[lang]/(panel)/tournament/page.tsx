import Link from "next/link";
import { Suspense } from "react";
import { PlaceActions, SettleButton, TournamentForm } from "@/components/admin/tournament";
import { Table, Td, Th } from "@/components/admin/ui";
import { Badge, Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { dayStartMs } from "@/core/rules/time";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDate, formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getTournamentPage } from "@/server/data/tournament";
import type { Placing, Result } from "@/server/services/tournament";

export const generateMetadata = () => titled((t) => t.admin.content.tournament.title);

export default async function AdminTournamentPage() {
  const tn = (await getI18n()).t.admin.content.tournament;
  return (
    <>
      <PageHeader title={tn.title} description={tn.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <TournamentBody />
      </Suspense>
    </>
  );
}

const STATUS_TONE = { pending: "warning", paid: "success", skipped: "outline" } as const;

async function TournamentBody() {
  const [d, { lang, t }] = await Promise.all([getTournamentPage(), getI18n()]);
  const tn = t.admin.content.tournament;
  const day = (key: string) => formatDate(dayStartMs(key), lang);
  return (
    <div className="flex flex-col gap-8">
      <TournamentForm initial={d.settings} />

      <section aria-labelledby="tn-now">
        <SectionTitle id="tn-now">{fmt(tn.thisWeek, { from: day(d.week.key), to: day(d.week.last) })}</SectionTitle>
        <p className="-mt-2 mb-3 text-sm text-ink-2">
          {fmt(tn.endsAt, { time: formatDateTime(d.week.endsAt, lang) })} · {tn.liveNote}
        </p>
        {d.current.length === 0 ? <Empty text={tn.emptyWeek} /> : <Standings rows={d.current} members={d.members} t={t} />}
      </section>

      {d.weeks.map((w) => (
        <section key={w.key} aria-labelledby={`tn-${w.key}`}>
          <SectionTitle
            id={`tn-${w.key}`}
            action={!w.settled && w.preview.length > 0 ? <SettleButton week={w.key} from={formatDateTime(w.settleFrom, lang)} ready={d.now >= w.settleFrom} /> : undefined}
          >
            {fmt(tn.weekOf, { from: day(w.key), to: day(w.last) })}
          </SectionTitle>
          {w.settled ? (
            <Results rows={w.rows} canPay={d.canPay} members={d.members} t={t} lang={lang} />
          ) : w.preview.length > 0 ? (
            <>
              <p className="-mt-2 mb-3 text-sm text-ink-2">{tn.notSettled}</p>
              <Standings rows={w.preview} members={d.members} t={t} />
            </>
          ) : (
            <Empty text={tn.nobody} />
          )}
        </section>
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{text}</p>;
}

function Member({ p, members }: { p: Placing; members: boolean }) {
  const body = (
    <>
      <span className="block font-medium">{p.name || "-"}</span>
      <span className="tnum block text-xs text-ink-3">{p.phone ?? "-"}</span>
    </>
  );
  return members ? (
    <Link href={`/members/${p.userId}`} className="hover:text-brand">
      {body}
    </Link>
  ) : (
    body
  );
}

function Standings({ rows, members, t }: { rows: Placing[]; members: boolean; t: Dict }) {
  const tn = t.admin.content.tournament;
  return (
    <Table minWidth={560}>
      <thead>
        <tr>
          <Th>{tn.placeCol}</Th>
          <Th>{tn.member}</Th>
          <Th align="right">{tn.bets}</Th>
          <Th align="right">{tn.prize}</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((p) => (
          <tr key={p.userId}>
            <Td className="tnum font-semibold">{p.rank}</Td>
            <Td>
              <Member p={p} members={members} />
            </Td>
            <Td align="right">
              <Money satang={p.bets} decimals="auto" />
            </Td>
            <Td align="right">
              <Money satang={p.prize} decimals="auto" />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function Results({ rows, canPay, members, t, lang }: { rows: Result[]; canPay: boolean; members: boolean; t: Dict; lang: Locale }) {
  const tn = t.admin.content.tournament;
  const waiting = rows.some((r) => r.status === "pending");
  return (
    <>
      <Table minWidth={760}>
        <thead>
          <tr>
            <Th>{tn.placeCol}</Th>
            <Th>{tn.member}</Th>
            <Th align="right">{tn.bets}</Th>
            <Th align="right">{tn.prize}</Th>
            <Th>{tn.status}</Th>
            <Th />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="tnum font-semibold">{r.rank}</Td>
              <Td>
                <Member p={r} members={members} />
              </Td>
              <Td align="right">
                <Money satang={r.bets} decimals="auto" />
              </Td>
              <Td align="right">
                <Money satang={r.prize} decimals="auto" />
              </Td>
              <Td>
                <Badge tone={STATUS_TONE[r.status]}>{tn.statuses[r.status]}</Badge>
                {r.decidedAt !== null && <span className="mt-1 block text-xs text-ink-3">{fmt(tn.decided, { staff: r.staff ?? "-", time: formatDateTime(r.decidedAt, lang) })}</span>}
                {r.note && <span className="block text-xs text-ink-2">{r.note}</span>}
              </Td>
              <Td align="right">{r.status === "pending" && canPay ? <PlaceActions id={r.id} member={r.name || r.phone || "-"} place={r.rank} prize={r.prize} /> : null}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {waiting && !canPay && <p className="mt-2 text-sm text-ink-3">{tn.noPay}</p>}
    </>
  );
}
