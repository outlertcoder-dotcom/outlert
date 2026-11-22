"use client";

import { BellPlus, BellRing } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveSearchAction } from "@/server/modules/discovery/actions";

/** "Save search": get notified when new deals match these filters. */
export function SaveSearchButton({ params, saved, signedIn, returnTo }: { params: Record<string, string>; saved: boolean; signedIn: boolean; returnTo: string }) {
  const [isSaved, setSaved] = useState(saved);
  const [pending, start] = useTransition();
  if (!signedIn) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href={`/login?next=${encodeURIComponent(returnTo)}`}>
          <BellPlus aria-hidden /> Save search
        </Link>
      </Button>
    );
  }
  if (isSaved) {
    return (
      <Button asChild variant="soft" size="sm">
        <Link href="/dashboard/searches">
          <BellRing aria-hidden /> Saved · alerts on
        </Link>
      </Button>
    );
  }
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await saveSearchAction({ params });
          if (!r.ok) return void toast.error(r.message);
          setSaved(true);
          toast.success("Search saved. We'll let you know when new deals match.");
        })
      }
    >
      <BellPlus aria-hidden /> Save search
    </Button>
  );
}
