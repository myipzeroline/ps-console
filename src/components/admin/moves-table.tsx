import Link from "next/link";
import { AccountCell } from "@/components/admin/money-cells";
import { Table, Td, Th } from "@/components/admin/ui";
import { Badge, Money, type BadgeTone } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dictionaries";
import { fmt, formatDateTime, formatNumber } from "@/i18n/format";
import type { AllMoves } from "@/server/data/money";

type Row = AllMoves["rows"][number];

const KIND_TONE: Record<Row["source"], BadgeTone> = { wallet: "brand", game: "neutral", bank: "outline", points: "gold" };

/** Into the game, unless it is a withdrawal taking credit out of it. */
export const gameOut = (reason: string) => reason === "withdraw";

/** What a movement was, in the viewer's words: its part of the system and its own kind. */
export function moveLabel(r: Pick<Row, "source" | "kind" | "wallet" | "status">, t: Dict): { part: string; kind: string; detail: string | null } {
  const al = t.admin.ops.money.all;
  switch (r.source) {
    case "wallet":
      return {
        part: al.kinds.wallet,
        kind: t.ledger.tx[r.kind as keyof Dict["ledger"]["tx"]] ?? r.kind,
        detail: r.wallet ? (t.admin.ops.ledger.wallets[r.wallet as keyof Dict["admin"]["ops"]["ledger"]["wallets"]] ?? r.wallet) : null,
      };
    case "game": {
      const g = t.admin.content.games;
      return {
        part: al.kinds.game,
        kind: g.reasons[r.kind as keyof typeof g.reasons] ?? r.kind,
        detail: [gameOut(r.kind) ? al.gameOut : al.gameIn, r.status ? (g.status[r.status as keyof typeof g.status] ?? r.status) : null]
          .filter(Boolean)
          .join(" · "),
      };
    }
    case "bank":
      return { part: al.kinds.bank, kind: t.admin.content.banks.kinds[r.kind as keyof Dict["admin"]["content"]["banks"]["kinds"]] ?? r.kind, detail: null };
    default:
      return {
        part: al.kinds.points,
        kind: t.admin.people.member.pointKinds[r.kind as keyof Dict["admin"]["people"]["member"]["pointKinds"]] ?? r.kind,
        detail: null,
      };
  }
}

/** Every money movement as one table, newest first: when, what, whose, how much and what was left, the references, and who did it. */
export function MovesTable({ d, t, lang }: { d: AllMoves; t: Dict; lang: Locale }) {
  const al = t.admin.ops.money.all;
  return (
    <Table minWidth={1040}>
      <thead>
        <tr>
          <Th>{al.cols.time}</Th>
          <Th>{al.cols.kind}</Th>
          <Th>{al.cols.who}</Th>
          <Th align="right">{al.cols.amount}</Th>
          <Th align="right">{al.cols.after}</Th>
          <Th>{al.cols.ref}</Th>
          <Th>{al.cols.staff}</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {d.rows.map((r) => {
          const label = moveLabel(r, t);
          const points = r.source === "points";
          const signed = r.source === "game" ? (gameOut(r.kind) ? -r.amount : r.amount) : r.amount;
          return (
            <tr key={r.key} className="align-top hover:bg-panel">
              <Td className="tnum whitespace-nowrap text-ink-2">{formatDateTime(r.at, lang)}</Td>
              <Td>
                <Badge tone={KIND_TONE[r.source]}>{label.part}</Badge>
                <span className="mt-1 block text-ink">{label.kind}</span>
                {label.detail && <span className="block text-xs text-ink-3">{label.detail}</span>}
              </Td>
              <Td>
                {r.account ? (
                  <AccountCell bankCode={r.account.bankCode} account={`··${r.account.last4}`} name={r.name} t={t} />
                ) : d.members && r.userId !== null ? (
                  <Link href={`/members/${r.userId}`} className="block hover:text-brand">
                    <span className="block font-medium">{r.name || "-"}</span>
                    <span className="tnum block text-xs text-ink-3">{r.phone ?? ""}</span>
                  </Link>
                ) : (
                  <>
                    <span className="block font-medium">{r.name || "-"}</span>
                    <span className="tnum block text-xs text-ink-3">{r.phone ?? ""}</span>
                  </>
                )}
              </Td>
              <Td align="right" className="whitespace-nowrap">
                {points ? (
                  <span className={signed < 0 ? "tnum font-semibold text-danger" : "tnum font-semibold text-success"}>
                    {fmt(al.points, { n: `${signed > 0 ? "+" : ""}${formatNumber(signed)}` })}
                  </span>
                ) : (
                  <Money satang={signed} sign decimals="auto" className={signed < 0 ? "font-semibold text-danger" : "font-semibold text-success"} />
                )}
              </Td>
              <Td align="right" className="whitespace-nowrap text-ink-2">
                {r.after === null ? "-" : points ? fmt(al.points, { n: formatNumber(r.after) }) : <Money satang={r.after} decimals="auto" />}
              </Td>
              <Td className="max-w-72 text-xs">
                {r.ref && (
                  <Link href={`/lookup?q=${encodeURIComponent(r.ref)}`} className="block font-mono break-all text-brand hover:underline">
                    {r.ref}
                  </Link>
                )}
                {r.note && <span className="block text-ink-2">{r.note}</span>}
              </Td>
              <Td className="text-ink-2">{r.staff ?? "-"}</Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
