"use client";

import { Check, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { REJECTION_REASONS, type RejectionReason } from "@/lib/deals/risk";
import { approveDealAction, rejectDealAction } from "@/server/modules/moderation/actions";

const REASON_LABEL: Record<RejectionReason, string> = {
  MISLEADING_PRICE: "Misleading price or discount",
  MISSING_DETAILS: "Missing details",
  BROKEN_LINK: "Link doesn't match",
  PROHIBITED: "Prohibited item",
  OFF_PLATFORM_PAYMENT: "Unsafe payment method",
  DUPLICATE: "Duplicate",
  WRONG_CATEGORY: "Wrong category",
  IMAGES: "Photos don't match",
  OTHER: "Other",
};

export function ReviewActions({ dealId, title }: { dealId: string; title: string }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [reason, setReason] = useState<RejectionReason>("MISSING_DETAILS");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<null | "approved" | "rejected">(null);

  if (done) return <p className="text-sm font-medium text-muted-foreground" role="status">{done === "approved" ? "Approved and live." : "Rejected. The seller has been told why."}</p>;

  if (mode === "reject") {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await rejectDealAction({ dealId, reason, message: message || undefined, note: note || undefined });
            if (!r.ok) return void toast.error(r.message);
            toast.success(`Rejected “${title}”`);
            setDone("rejected");
          });
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Reason
          <Select value={reason} onChange={(e) => setReason(e.target.value as RejectionReason)}>
            {Object.entries(REASON_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <p className="rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">Seller sees: {REJECTION_REASONS[reason]}</p>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Extra note to the seller (optional)
          <Textarea rows={2} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Be specific about what to change." />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Internal note (staff only)
          <Textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={() => setMode("idle")}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={pending}>
            Reject deal
          </Button>
        </div>
      </form>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await approveDealAction({ dealId });
            if (!r.ok) return void toast.error(r.message);
            toast.success(r.data.graduated ? "Approved. The channel can now publish without review." : `Approved “${title}”`);
            setDone("approved");
          })
        }
      >
        <Check aria-hidden /> Approve
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => setMode("reject")}>
        <X aria-hidden /> Reject…
      </Button>
    </div>
  );
}
