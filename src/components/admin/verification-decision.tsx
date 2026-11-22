"use client";

import { Eye } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decideVerificationAction, revealRegistrationAction } from "@/server/modules/trust/actions";

export function RevealRegistration({ requestId, masked }: { requestId: string; masked: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-mono">{value ?? masked}</span>
      {value ? null : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await revealRegistrationAction({ requestId });
              if (!r.ok) return void toast.error(r.message);
              setValue(r.data ?? "—");
            })
          }
        >
          <Eye aria-hidden /> Show
        </Button>
      )}
    </span>
  );
}

export function VerificationDecision({ requestId, ownChannel }: { requestId: string; ownChannel: boolean }) {
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (ownChannel) return <p className="text-sm text-muted-foreground">This is your own channel, so another admin must decide.</p>;
  if (done) return <p className="text-sm font-medium" role="status">{done}</p>;
  const decide = (approve: boolean) =>
    start(async () => {
      const r = await decideVerificationAction({ requestId, approve, note });
      if (!r.ok) return void toast.error(r.fieldErrors?.note?.[0] ?? r.message);
      const msg = approve ? "Approved. The badge is live and the business has been told." : "Not approved. The business has been told what to fix.";
      toast.success(msg);
      setDone(msg);
    });
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`v-note-${requestId}`} className="text-sm font-medium">Note to the business</label>
      <Textarea id={`v-note-${requestId}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Required if you don't approve: say what's missing." />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => decide(true)}>Approve</Button>
        <Button size="sm" variant="outline" disabled={pending || note.trim().length < 5} onClick={() => decide(false)}>Don&apos;t approve</Button>
      </div>
    </div>
  );
}
