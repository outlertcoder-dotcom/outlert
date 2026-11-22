"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { appealAction } from "@/server/modules/trust/actions";

export function AppealForm({ actionId, by }: { actionId: string; by: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Appeal this decision
        </Button>
        <span className="text-xs text-muted-foreground">You can appeal until {by}.</span>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await appealAction({ actionId, message });
          if (!r.ok) return setError(r.fieldErrors?.message?.[0] ?? r.message);
          toast.success("Appeal sent. Someone who wasn't involved will review it.");
        });
      }}
    >
      <label htmlFor={`appeal-${actionId}`} className="text-sm font-medium">
        Why should we reconsider?
      </label>
      <Textarea id={`appeal-${actionId}`} rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Explain what we got wrong, and include anything that helps (for example, where the original price came from)." aria-describedby={error ? `appeal-err-${actionId}` : undefined} />
      {error ? (
        <p id={`appeal-err-${actionId}`} className="text-sm font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending || message.trim().length < 20}>
          Send appeal
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">You can appeal each decision once. {message.trim().length < 20 ? `${20 - message.trim().length} more characters needed.` : ""}</p>
    </form>
  );
}
