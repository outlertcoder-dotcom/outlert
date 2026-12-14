"use client";

import { Clock } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { formatDealEnd } from "@/lib/deals/expiry";

const subscribe = (cb: () => void) => {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
};
const getNow = () => Math.floor(Date.now() / 60_000) * 60_000;

/**
 * "Ends in 2 days" (relative to the viewer's clock); the exact end is shown in Eastern Time, where deals end.
 * Server render uses the request time; the client corrects it after hydration.
 */
export function Expiry({
  expiresAt,
  serverNow,
  className,
  long = false,
  compact = false,
  icon = true,
}: {
  expiresAt: string;
  serverNow: number;
  className?: string;
  long?: boolean;
  compact?: boolean;
  icon?: boolean;
}) {
  const now = useSyncExternalStore(subscribe, getNow, () => serverNow);
  const end = new Date(expiresAt).getTime();
  const ms = end - now;
  const urgent = ms > 0 && ms < 48 * 3_600_000;
  let text: string;
  if (ms <= 0) text = compact ? "Ended" : "Expired";
  else if (compact) {
    text =
      ms < 3_600_000
        ? `${Math.max(1, Math.round(ms / 60_000))}m left`
        : ms < 86_400_000
          ? `${Math.round(ms / 3_600_000)}h left`
          : `${Math.round(ms / 86_400_000)}d left`;
  } else if (ms < 3_600_000) text = `Ends in ${Math.max(1, Math.round(ms / 60_000))} min`;
  else if (ms < 24 * 3_600_000) text = `Ends in ${Math.round(ms / 3_600_000)} h`;
  else {
    const days = Math.round(ms / 86_400_000);
    text = `Ends in ${days} day${days === 1 ? "" : "s"}`;
  }
  return (
    <span
      className={cn("inline-flex items-center gap-1", urgent && "font-medium text-destructive", className)}
      title={formatDealEnd(expiresAt)}
      suppressHydrationWarning
    >
      {icon ? <Clock className="size-3.5 shrink-0" aria-hidden /> : null}
      <span suppressHydrationWarning>{text}</span>
      {long && ms > 0 ? (
        <span className="text-muted-foreground" suppressHydrationWarning>
          · {formatDealEnd(expiresAt)}
        </span>
      ) : null}
    </span>
  );
}
