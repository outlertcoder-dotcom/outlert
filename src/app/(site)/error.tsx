"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/states/error-state";

export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorState onRetry={retry} digest={digest} />;
}
