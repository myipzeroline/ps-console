"use client";

import { Eye, KeyRound, Lock, LockOpen, RefreshCw, Upload, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { CopyButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import {
  createGameAccountAction,
  pushGameCreditAction,
  recheckTransfersAction,
  resetGamePasswordAction,
  revealGamePasswordAction,
  setGameAccountEnabledAction,
} from "@/server/actions/admin";
import type { AnyActionResult } from "@/lib/action";

function useAction() {
  const toast = useToast();
  const done = useI18n().t.admin.content.done;
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<AnyActionResult>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message || done);
      else toast.error(r.error);
    });
  return { pending, run, start, toast };
}

/** The member page's pussy888 box: make the account, see or reset its password, lock it, push waiting credit. */
export function GameAccountTools({
  userId,
  hasAccount,
  active,
  siteBalance,
}: {
  userId: number;
  hasAccount: boolean;
  active: boolean;
  siteBalance: number;
}) {
  const { t } = useI18n();
  const g = t.admin.content.games.account;
  const ask = useConfirm();
  const { pending, run, start, toast } = useAction();
  const [password, setPassword] = useState<string | null>(null);

  if (!hasAccount) {
    return (
      <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => createGameAccountAction(userId))}>
        <UserPlus className="size-4" aria-hidden="true" />
        {g.create}
      </Button>
    );
  }

  const reveal = () =>
    start(async () => {
      const r = await revealGamePasswordAction(userId);
      if (r.ok) setPassword(r.data.password);
      else toast.error(r.error);
    });

  const reset = async () => {
    const answer = await ask({ title: g.reset, note: g.resetConfirm, confirmLabel: g.reset, tone: "danger" });
    if (!answer.ok) return;
    start(async () => {
      const r = await resetGamePasswordAction(userId);
      if (r.ok) {
        setPassword(r.data.password);
        toast.success(r.message || g.newPassword);
      } else toast.error(r.error);
    });
  };

  const toggle = async () => {
    if (active) {
      const answer = await ask({ title: g.lock, note: g.lockConfirm, confirmLabel: g.lock, tone: "danger" });
      if (!answer.ok) return;
    }
    run(() => setGameAccountEnabledAction(userId, !active));
  };

  return (
    <div className="flex flex-col gap-3">
      {password && (
        <p className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-panel px-3 py-2 text-sm">
          <span className="text-ink-3">{g.password}</span>
          <span className="font-mono text-base font-semibold tracking-wider">{password}</span>
          <CopyButton text={password} />
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!password && (
          <Button variant="secondary" size="sm" loading={pending} onClick={reveal}>
            <Eye className="size-4" aria-hidden="true" />
            {g.show}
          </Button>
        )}
        <Button variant="secondary" size="sm" disabled={pending} onClick={reset}>
          <KeyRound className="size-4" aria-hidden="true" />
          {g.reset}
        </Button>
        <Button variant={active ? "danger" : "secondary"} size="sm" disabled={pending} onClick={toggle}>
          {active ? <Lock className="size-4" aria-hidden="true" /> : <LockOpen className="size-4" aria-hidden="true" />}
          {active ? g.lock : g.unlock}
        </Button>
        {siteBalance > 0 && (
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => pushGameCreditAction(userId))}>
            <Upload className="size-4" aria-hidden="true" />
            {g.push}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The pussy888 page's "check with pussy888 now" button. */
export function RecheckTransfersButton({ disabled }: { disabled?: boolean }) {
  const { t } = useI18n();
  const { pending, run } = useAction();
  return (
    <Button variant="secondary" size="sm" disabled={disabled} loading={pending} onClick={() => run(() => recheckTransfersAction())}>
      <RefreshCw className="size-4" aria-hidden="true" />
      {t.admin.content.games.recheck}
    </Button>
  );
}
