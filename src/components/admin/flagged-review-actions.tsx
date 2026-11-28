"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { hideReviewAction, keepReviewAction } from "@/server/modules/reviews/actions";

/** Remove / Keep buttons on /admin/reviews. Both are audited server-side. */
export function FlaggedReviewActions({ reviewId }: { reviewId: string }) {
  const [pending, start] = useTransition();
  const run = (fn: typeof hideReviewAction | typeof keepReviewAction, done: string) =>
    start(async () => {
      const r = await fn({ reviewId });
      if (!r.ok) return void toast.error(r.message);
      toast.success(done);
    });
  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant="destructive"
        disabled={pending}
        onClick={() => run(hideReviewAction, "Review removed")}
      >
        Remove review
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(keepReviewAction, "Flags cleared")}>
        Keep
      </Button>
    </div>
  );
}
