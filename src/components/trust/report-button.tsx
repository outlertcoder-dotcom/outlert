"use client";

import { CheckCircle2, Flag } from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ReportReason } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { REPORT_REASONS } from "@/lib/moderation/policy";
import { reportAction } from "@/server/modules/trust/actions";

const DEAL_REASONS: ReportReason[] = ["FRAUD", "MISLEADING_DISCOUNT", "FAKE_PRODUCT", "EXPIRED_NOT_MARKED", "BROKEN_LINK", "SPAM", "INAPPROPRIATE", "OTHER"];
const CHANNEL_REASONS: ReportReason[] = ["FRAUD", "SUSPICIOUS_BUSINESS", "FAKE_PRODUCT", "SPAM", "INAPPROPRIATE", "OTHER"];

/**
 * "Report" for a deal or channel. Signed-out visitors are sent to sign in first
 * (reports need an account so they can't be mass-submitted anonymously).
 */
export function ReportButton({ target, signedIn, returnTo, variant = "ghost", className }: { target: { dealId: string } | { channelId: string }; signedIn: boolean; returnTo: string; variant?: "ghost" | "outline"; className?: string }) {
  const isDeal = "dealId" in target;
  const reasons = isDeal ? DEAL_REASONS : CHANNEL_REASONS;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { duplicate: boolean }>(null);
  const [pending, start] = useTransition();
  const name = useId();

  const trigger = (
    <Button variant={variant} size="sm" className={cn("text-muted-foreground", className)}>
      <Flag aria-hidden /> Report
    </Button>
  );
  if (!signedIn) {
    return (
      <Button asChild variant={variant} size="sm" className={cn("text-muted-foreground", className)}>
        <Link href={`/login?next=${encodeURIComponent(returnTo)}`}>
          <Flag aria-hidden /> Report
        </Link>
      </Button>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setTimeout(() => (setSent(null), setReason(null), setDetails(""), setError(null)), 200);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        {sent ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center" role="status">
            <CheckCircle2 className="size-10 text-success" aria-hidden />
            <DialogTitle>{sent.duplicate ? "You've already reported this" : "Thanks for letting us know"}</DialogTitle>
            <DialogDescription>We review every report. You&apos;ll get a notification when we&apos;ve looked at it. Your report is anonymous to the seller.</DialogDescription>
            <Button className="mt-2" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reason) return setError("Choose a reason.");
              setError(null);
              start(async () => {
                const r = await reportAction({ ...target, reason, details: details.trim() || undefined });
                if (!r.ok) return setError(r.fieldErrors?.details?.[0] ?? r.message);
                setSent({ duplicate: r.data.duplicate });
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Report this {isDeal ? "deal" : "channel"}</DialogTitle>
              <DialogDescription>What&apos;s wrong? If you&apos;ve lost money or feel unsafe, also contact your bank or local police.</DialogDescription>
            </DialogHeader>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="sr-only">Reason</legend>
              {reasons.map((r) => (
                <label key={r} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/60", reason === r && "border-primary bg-primary-soft/50")}>
                  <input type="radio" name={name} value={r} checked={reason === r} onChange={() => (setReason(r), setError(null))} className="mt-1 size-4 accent-[var(--primary)]" />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium">{REPORT_REASONS[r].label}</span>
                    <span className="text-xs text-muted-foreground">{REPORT_REASONS[r].help}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <span>
                Details {reason === "OTHER" ? "" : <span className="font-normal text-muted-foreground">(optional)</span>}
              </span>
              <Textarea rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything that helps us check, like what the seller asked you to do." />
            </label>
            {error ? (
              <p className="text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Send report
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
