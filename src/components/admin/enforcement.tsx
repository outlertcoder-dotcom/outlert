"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { TrustLevel } from "@/generated/prisma/enums";
import type { ActionResult } from "@/lib/errors";
import { ACCOUNT_REASONS, REMOVAL_LABEL, REMOVAL_REASONS, SUSPENSION_DAYS, suspensionLabel, type SuspensionDays } from "@/lib/moderation/policy";
import {
  dismissReportsAction,
  reinstateChannelAction,
  reinstateUserAction,
  removeDealAction,
  restoreDealAction,
  suspendChannelAction,
  suspendUserAction,
  trustLevelAction,
  verificationAction,
  warnUserAction,
} from "@/server/modules/trust/actions";

/*
 * Moderator tools. Every destructive action opens a dialog that shows what the
 * member will read, asks for a reason, and takes an optional staff-only note.
 */

type Size = "sm" | "default";

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, ok: string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.message);
      toast.success(ok);
      after?.();
    });
  return { pending, run };
}

function ActionDialog({
  trigger,
  title,
  description,
  submit,
  destructive,
  children,
  onSubmit,
  pending,
  open,
  setOpen,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  submit: string;
  destructive?: boolean;
  children: ReactNode;
  onSubmit: () => void;
  pending: boolean;
  open: boolean;
  setOpen: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function ReasonSelect<K extends string>({ value, onChange, options }: { value: K; onChange: (k: K) => void; options: Record<K, string> }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as K)}>
      {(Object.keys(options) as K[]).map((k) => (
        <option key={k} value={k}>
          {options[k]}
        </option>
      ))}
    </Select>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Internal note" hint="Only staff can see this.">
      <Textarea rows={2} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

// ------------------------------------------------------------------ deals

export function RemoveDealButton({ dealId, title, reportIds, size = "sm" }: { dealId: string; title: string; reportIds?: string[]; size?: Size }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof REMOVAL_REASONS>("MISLEADING");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  return (
    <ActionDialog
      open={open}
      setOpen={setOpen}
      pending={pending}
      trigger={
        <Button variant="destructive" size={size}>
          Remove deal
        </Button>
      }
      title="Remove this deal?"
      description={<>“{title}” will disappear from Outlert. The seller is told why and can appeal.{reportIds?.length ? ` ${reportIds.length} report${reportIds.length === 1 ? "" : "s"} will be closed and the reporters thanked.` : ""}</>}
      submit="Remove deal"
      destructive
      onSubmit={() => run(() => removeDealAction({ dealId, reason, message: message || undefined, note: note || undefined, reportIds }), "Deal removed", () => setOpen(false))}
    >
      <Field label="Reason">
        <ReasonSelect value={reason} onChange={setReason} options={REMOVAL_LABEL} />
      </Field>
      <p className="rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">Seller reads: {REMOVAL_REASONS[reason]}</p>
      <Field label="Extra explanation for the seller (optional)">
        <Textarea rows={2} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <NoteField value={note} onChange={setNote} />
    </ActionDialog>
  );
}

export function RestoreDealButton({ dealId }: { dealId: string }) {
  const { pending, run } = useRun();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => restoreDealAction({ dealId }), "Deal restored")}>
      Restore
    </Button>
  );
}

export function DismissReportsButton({ reportIds, size = "sm" }: { reportIds: string[]; size?: Size }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  return (
    <ActionDialog
      open={open}
      setOpen={setOpen}
      pending={pending}
      trigger={
        <Button variant="outline" size={size}>
          No violation
        </Button>
      }
      title="Close these reports?"
      description="Nothing changes for the seller. Reporters are told we reviewed it. A hidden deal goes back on show."
      submit="Close reports"
      onSubmit={() => run(() => dismissReportsAction({ reportIds, note: note || undefined }), "Reports closed", () => setOpen(false))}
    >
      <NoteField value={note} onChange={setNote} />
    </ActionDialog>
  );
}

// ------------------------------------------------------------------ users

export function WarnUserButton({ userId, name, reportIds }: { userId: string; name: string; reportIds?: string[] }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof ACCOUNT_REASONS>("REPEATED_VIOLATIONS");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  return (
    <ActionDialog
      open={open}
      setOpen={setOpen}
      pending={pending}
      trigger={
        <Button variant="outline" size="sm">
          Warn
        </Button>
      }
      title={`Warn ${name}?`}
      description="They get a notification and email, and it appears on their account standing page."
      submit="Send warning"
      onSubmit={() => run(() => warnUserAction({ userId, reason, message, note: note || undefined, reportIds }), "Warning sent", () => setOpen(false))}
    >
      <Field label="Reason">
        <ReasonSelect value={reason} onChange={setReason} options={ACCOUNT_REASONS} />
      </Field>
      <Field label="Message to the member" hint="At least 10 characters. Be specific and polite.">
        <Textarea rows={3} maxLength={600} required minLength={10} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <NoteField value={note} onChange={setNote} />
    </ActionDialog>
  );
}

export function SuspendUserButton({ userId, name, reportIds, canSuspendChannels, hasChannel }: { userId: string; name: string; reportIds?: string[]; canSuspendChannels: boolean; hasChannel: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof ACCOUNT_REASONS>("REPEATED_VIOLATIONS");
  const [days, setDays] = useState<SuspensionDays>(7);
  const [ban, setBan] = useState(false);
  const [channels, setChannels] = useState(hasChannel && canSuspendChannels);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  return (
    <ActionDialog
      open={open}
      setOpen={setOpen}
      pending={pending}
      trigger={
        <Button variant="destructive" size="sm">
          Suspend…
        </Button>
      }
      title={`Suspend ${name}?`}
      description="They're signed out everywhere straight away and can't sign in until the suspension ends."
      submit={ban ? "Close account" : "Suspend"}
      destructive
      onSubmit={() => run(() => suspendUserAction({ userId, reason, days: ban ? null : days, ban, suspendChannels: channels, message: message || undefined, note: note || undefined, reportIds }), ban ? "Account closed" : "Account suspended", () => setOpen(false))}
    >
      <Field label="Reason">
        <ReasonSelect value={reason} onChange={setReason} options={ACCOUNT_REASONS} />
      </Field>
      <Field label="How long">
        <Select value={ban ? "ban" : String(days)} onChange={(e) => (e.target.value === "ban" ? setBan(true) : (setBan(false), setDays(e.target.value === "null" ? null : (Number(e.target.value) as SuspensionDays))))}>
          {SUSPENSION_DAYS.map((d) => (
            <option key={String(d)} value={String(d)}>
              {suspensionLabel(d)}
            </option>
          ))}
          <option value="ban">Close the account permanently</option>
        </Select>
      </Field>
      {hasChannel && canSuspendChannels ? (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={channels} onChange={(e) => setChannels(e.target.checked)} />
          <span>Also suspend their channel, so its deals are hidden. It comes back if the account is reinstated.</span>
        </label>
      ) : null}
      <Field label="Message to the member (optional)">
        <Textarea rows={2} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <NoteField value={note} onChange={setNote} />
    </ActionDialog>
  );
}

export function ReinstateUserButton({ userId }: { userId: string }) {
  const { pending, run } = useRun();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => reinstateUserAction({ userId }), "Account reinstated")}>
      Reinstate
    </Button>
  );
}

// ------------------------------------------------------------------ channels

export function SuspendChannelButton({ channelId, handle, reportIds, size = "sm" }: { channelId: string; handle: string; reportIds?: string[]; size?: Size }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<keyof typeof ACCOUNT_REASONS>("SCAM");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  return (
    <ActionDialog
      open={open}
      setOpen={setOpen}
      pending={pending}
      trigger={
        <Button variant="destructive" size={size}>
          Suspend channel
        </Button>
      }
      title={`Suspend @${handle}?`}
      description="The channel and all its deals are hidden. The owner can still sign in, see why, and appeal."
      submit="Suspend channel"
      destructive
      onSubmit={() => run(() => suspendChannelAction({ channelId, reason, message: message || undefined, note: note || undefined, reportIds }), "Channel suspended", () => setOpen(false))}
    >
      <Field label="Reason">
        <ReasonSelect value={reason} onChange={setReason} options={ACCOUNT_REASONS} />
      </Field>
      <Field label="Message to the owner (optional)">
        <Textarea rows={2} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <NoteField value={note} onChange={setNote} />
    </ActionDialog>
  );
}

export function ReinstateChannelButton({ channelId }: { channelId: string }) {
  const { pending, run } = useRun();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => reinstateChannelAction({ channelId }), "Channel reinstated")}>
      Reinstate channel
    </Button>
  );
}

const TRUST_HELP: Record<TrustLevel, string> = {
  NEW: "First deals are reviewed, then it graduates automatically.",
  STANDARD: "Publishes straight away unless a deal looks risky.",
  TRUSTED: "Publishes straight away; only serious risks are reviewed.",
  RESTRICTED: "Every deal is reviewed before it goes live.",
};

export function TrustLevelControl({ channelId, level }: { channelId: string; level: TrustLevel }) {
  const [value, setValue] = useState<TrustLevel>(level);
  const { pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`trust-${channelId}`} className="sr-only">
          Trust level
        </label>
        <Select id={`trust-${channelId}`} value={value} onChange={(e) => setValue(e.target.value as TrustLevel)} className="w-44">
          {(Object.keys(TRUST_HELP) as TrustLevel[]).map((t) => (
            <option key={t} value={t}>
              {t[0] + t.slice(1).toLowerCase()}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="outline" disabled={pending || value === level} onClick={() => run(() => trustLevelAction({ channelId, level: value }), "Trust level updated")}>
          Save
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{TRUST_HELP[value]}</p>
    </div>
  );
}

export function VerificationControl({ channelId, verified }: { channelId: string; verified: boolean }) {
  const { pending, run } = useRun();
  return verified ? (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => verificationAction({ channelId, verified: false }), "Verified badge removed")}>
      Remove verified badge
    </Button>
  ) : (
    <Button size="sm" disabled={pending} onClick={() => run(() => verificationAction({ channelId, verified: true }), "Channel verified")}>
      Mark as verified
    </Button>
  );
}
