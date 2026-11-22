"use client";

import { Bookmark } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { setSavedAction } from "@/server/modules/deals/actions";

/**
 * Bookmark toggle. Optimistic; rolls back with a toast on failure.
 * Signed-out visitors get a small prompt to sign in (returns them here after).
 */
export function SaveButton({ dealId, initialSaved = false, variant = "icon", className }: { dealId: string; initialSaved?: boolean; variant?: "icon" | "full"; className?: string }) {
  const { data: session, isPending: sessionPending } = useSession();
  const pathname = usePathname();
  const [saved, setSaved] = useState(initialSaved);
  const [optimistic, setOptimistic] = useOptimistic(saved);
  const [, start] = useTransition();

  const label = optimistic ? "Saved" : "Save";
  const aria = optimistic ? "Remove from saved deals" : "Save deal";
  const body = (
    <>
      <Bookmark className={cn("size-4.5", optimistic && "fill-current")} aria-hidden />
      {variant === "full" ? <span>{label}</span> : null}
    </>
  );
  const base =
    variant === "icon"
      ? "grid size-9 place-items-center rounded-full bg-background/90 text-foreground shadow-sm backdrop-blur transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      : "inline-flex h-10 items-center gap-2 rounded-lg border bg-card px-4 text-sm font-medium transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  if (!session && !sessionPending) {
    return (
      <Popover>
        <PopoverTrigger className={cn(base, className)} aria-label="Save deal">
          {body}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64">
          <p className="text-sm font-semibold">Save deals for later</p>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to keep a list of deals and get a heads-up before they expire.</p>
          <div className="mt-3 flex gap-2">
            <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Sign in
            </Link>
            <Link href={`/signup?next=${encodeURIComponent(pathname)}`} className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border text-sm font-medium hover:bg-accent">
              Sign up
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={optimistic}
      aria-label={aria}
      disabled={sessionPending}
      className={cn(base, optimistic && "text-primary", className)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = !optimistic;
        start(async () => {
          setOptimistic(next);
          const r = await setSavedAction({ dealId, saved: next });
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          setSaved(r.data.saved);
          toast.success(r.data.saved ? "Saved" : "Removed from saved", {
            id: `save-${dealId}`,
            action: r.data.saved ? { label: "View saved", onClick: () => location.assign(new URL("/dashboard/saved", location.origin)) } : undefined,
          });
        });
      }}
    >
      {body}
    </button>
  );
}
