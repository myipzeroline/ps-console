"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useRun } from "@/components/admin/forms";
import { Table, Td, Th } from "@/components/admin/ui";
import { BankLogo } from "@/components/admin/bank-logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { bankName } from "@/i18n/labels";
import { moveBankAction, setBankOnAction } from "@/server/actions/admin";

export type BankRow = { code: string; on: boolean; members: number; qr: boolean };

/** Every bank in the order members see them: move up or down, and switch on or off what members may pick. */
export function BankListTable({ banks, canManage }: { banks: BankRow[]; canManage: boolean }) {
  const { t } = useI18n();
  const p = t.admin.content.bankList;
  const { pending, run } = useRun();
  return (
    <Table minWidth={620}>
      <thead>
        <tr>
          <Th>{p.colOrder}</Th>
          <Th>{p.colBank}</Th>
          <Th align="right">{p.colMembers}</Th>
          <Th>{p.colQr}</Th>
          <Th align="right">{p.colOn}</Th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {banks.map((b, i) => {
          const name = bankName(b.code, t);
          return (
            <tr key={b.code}>
              <Td className="whitespace-nowrap">
                <span className="flex items-center gap-1">
                  <span className="tnum w-6 text-right text-ink-3">{i + 1}</span>
                  {canManage && (
                    <>
                      <Button
                        size="iconSm"
                        variant="ghost"
                        disabled={pending || i === 0}
                        onClick={() => run(() => moveBankAction(b.code, -1))}
                        aria-label={`${p.up}: ${name}`}
                      >
                        <ChevronUp className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        size="iconSm"
                        variant="ghost"
                        disabled={pending || i === banks.length - 1}
                        onClick={() => run(() => moveBankAction(b.code, 1))}
                        aria-label={`${p.down}: ${name}`}
                      >
                        <ChevronDown className="size-4" aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </span>
              </Td>
              <Td>
                <span className={`flex items-center gap-3 ${b.on ? "" : "text-ink-3"}`}>
                  <BankLogo code={b.code} size={32} className={b.on ? "" : "opacity-60 grayscale"} />
                  <span className="min-w-0">
                    <span className="block font-medium">{name}</span>
                    <span className="block text-xs text-ink-3 uppercase">{b.code}</span>
                  </span>
                </span>
              </Td>
              <Td align="right" className="tnum whitespace-nowrap">
                {fmt(p.members, { n: b.members.toLocaleString("en-US") })}
              </Td>
              <Td>{b.qr ? <Badge tone="success">{p.qrYes}</Badge> : <span className="text-xs text-ink-3">{p.qrNo}</span>}</Td>
              <Td align="right">
                {canManage ? (
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={b.on}
                      disabled={pending}
                      onChange={(e) => run(() => setBankOnAction(b.code, e.target.checked))}
                      className="size-4 accent-[var(--color-brand)]"
                      aria-label={`${p.colOn}: ${name}`}
                    />
                    {b.on ? p.on : p.off}
                  </label>
                ) : (
                  <Badge tone={b.on ? "success" : "neutral"}>{b.on ? p.on : p.off}</Badge>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
