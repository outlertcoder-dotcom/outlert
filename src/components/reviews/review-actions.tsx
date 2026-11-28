"use client";

import { Flag, MessageSquareReply } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewReplySchema } from "@/lib/validation/review";
import { flagReviewAction, replyToReviewAction } from "@/server/modules/reviews/actions";

/** "Flag" for signed-in members (not on their own review). */
export function FlagReviewButton({ reviewId, initialFlagged }: { reviewId: string; initialFlagged: boolean }) {
  const [flagged, setFlagged] = useState(initialFlagged);
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 px-2 text-xs text-muted-foreground"
      disabled={flagged || pending}
      onClick={() =>
        start(async () => {
          const r = await flagReviewAction({ reviewId });
          if (!r.ok) return void toast.error(r.message);
          setFlagged(true);
          toast.success("Thanks. Our moderators will take a look.");
        })
      }
    >
      <Flag className="size-3.5" aria-hidden /> {flagged ? "Flagged" : "Flag"}
    </Button>
  );
}

/** The channel owner's reply box (one public reply; saving again replaces it). */
export function ReplyToReview({ reviewId, existing }: { reviewId: string; existing: string | null }) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState(existing ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen(true)}>
        <MessageSquareReply className="size-3.5" aria-hidden /> {existing ? "Edit reply" : "Reply"}
      </Button>
    );
  }
  return (
    <form
      className="mt-2 flex w-full flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = reviewReplySchema.safeParse({ reviewId, reply });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check your reply.");
        start(async () => {
          const r = await replyToReviewAction(parsed.data);
          if (!r.ok) return setError(r.fieldErrors?.reply?.[0] ?? r.message);
          toast.success("Reply posted");
          setOpen(false);
        });
      }}
    >
      <label className="sr-only" htmlFor={`reply-${reviewId}`}>
        Your public reply
      </label>
      <Textarea
        id={`reply-${reviewId}`}
        rows={2}
        maxLength={1000}
        value={reply}
        onChange={(e) => (setReply(e.target.value), setError(null))}
        placeholder="Thank the reviewer or clear something up."
      />
      {error ? (
        <p className="text-sm font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Post reply
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
