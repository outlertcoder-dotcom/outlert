"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decideAppealAction } from "@/server/modules/trust/actions";

export function AppealDecision({ appealId, ownAction, reversible }: { appealId: string; ownAction: boolean; reversible: boolean }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  if (ownAction) return <p className="text-sm text-muted-foreground">You took the original action, so another admin must decide this appeal.</p>;
  if (done) return <p className="text-sm font-medium" role="status">{done}</p>;
  const decide = (decision: "uphold" | "overturn") =>
    start(async () => {
      const r = await decideAppealAction({ appealId, decision, note });
      if (!r.ok) return void toast.error(r.message);
      const msg = decision === "overturn" ? "Overturned. The member has been told and the action reversed." : "Upheld. The member has been told.";
      toast.success(msg);
      setDone(msg);
    });
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`note-${appealId}`} className="text-sm font-medium">
        Reply to the member
      </label>
      <Textarea id={`note-${appealId}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="They'll see this with the decision." />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending || !note.trim()} onClick={() => decide("overturn")}>
          Overturn{reversible ? " and reverse" : ""}
        </Button>
        <Button size="sm" variant="outline" disabled={pending || !note.trim()} onClick={() => decide("uphold")}>
          Keep decision
        </Button>
      </div>
    </div>
  );
}
