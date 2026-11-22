"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Error UI used by error.tsx boundaries. Never shows stack traces or raw messages. */
export function ErrorState({ onRetry, digest }: { onRetry?: () => void; digest?: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border bg-card px-6 py-14 text-center"
    >
      <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-destructive/10">
        <AlertTriangle className="size-6 text-destructive" aria-hidden />
      </span>
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        We couldn&apos;t load this page. Please try again. If it keeps happening, contact support
        {digest ? (
          <>
            {" "}
            and mention reference <code className="rounded bg-muted px-1 py-0.5 text-xs">{digest}</code>
          </>
        ) : null}
        .
      </p>
      {onRetry && (
        <Button className="mt-5" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  );
}
