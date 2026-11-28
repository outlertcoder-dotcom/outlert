"use client";

import { Star } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { reviewSchema } from "@/lib/validation/review";
import { deleteReviewAction, saveReviewAction } from "@/server/modules/reviews/actions";

const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/** Write or edit the viewer's review. Validated with the same Zod schema as the server. */
export function ReviewForm({
  dealId,
  initial,
}: {
  dealId: string;
  initial: { rating: number; body: string | null } | null;
}) {
  const [editing, setEditing] = useState(!initial);
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(initial?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const group = useId();
  const shown = hover || rating;

  if (!editing && initial) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-3 text-sm">
        <span className="font-medium">You rated this deal {initial.rating} of 5.</span>
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          Edit review
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await deleteReviewAction({ dealId });
              if (!r.ok) return void toast.error(r.message);
              toast.success("Review deleted");
            })
          }
        >
          Delete
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = reviewSchema.safeParse({ dealId, rating, body });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check your review.");
        setError(null);
        start(async () => {
          const r = await saveReviewAction(parsed.data);
          if (!r.ok) return setError(r.fieldErrors?.body?.[0] ?? r.fieldErrors?.rating?.[0] ?? r.message);
          toast.success(r.data.created ? "Thanks for your review!" : "Review updated");
          setEditing(false);
        });
      }}
    >
      <p className="text-sm font-semibold">{initial ? "Edit your review" : "Rate this deal"}</p>
      <fieldset className="flex items-center gap-3">
        <legend className="sr-only">Rating</legend>
        <div className="flex" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
              <input
                type="radio"
                name={group}
                value={n}
                checked={rating === n}
                onChange={() => (setRating(n), setError(null))}
                className="peer sr-only"
              />
              <Star
                className={cn(
                  "size-7 rounded-sm text-muted-foreground/40 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                  n <= shown && "fill-current text-warning",
                )}
                aria-hidden
              />
              <span className="sr-only">
                {n} star{n === 1 ? "" : "s"}
              </span>
            </label>
          ))}
        </div>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {RATING_WORDS[shown]}
        </span>
      </fieldset>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        <span>
          Your review <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <Textarea
          rows={3}
          maxLength={1000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Was the deal as described? How was the seller?"
        />
      </label>
      {error ? (
        <p className="text-sm font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {initial ? "Save changes" : "Post review"}
        </Button>
        {initial ? (
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">Reviews are public and show your first name and last initial.</p>
    </form>
  );
}
