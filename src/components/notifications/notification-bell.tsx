"use client";

import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { features } from "@/config/features";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/time";
import type { NotificationDTO } from "@/server/modules/notifications/types";

const POLL_MS = 60_000;

type Feed = { items: NotificationDTO[]; unread: number };

/**
 * Header bell for in-app notifications. Renders nothing for signed-out visitors.
 * Polls every 60s while the tab is visible and refreshes on focus; opening the
 * menu loads the latest items. Server: GET/POST /api/notifications.
 */
export function NotificationBell() {
  const { data: session } = useSession();
  // null = not loaded yet. State only changes after a fetch resolves (no sync setState in effects).
  const [feed, setFeed] = useState<Feed | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const res = await fetch("/api/notifications?limit=8", { signal: controller.signal, cache: "no-store" });
      if (res.ok) setFeed((await res.json()) as Feed);
    } catch {
      /* aborted or offline: the next poll retries */
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    // First load is deferred to a timer callback, like every poll after it.
    const first = window.setTimeout(() => void load(), 0);
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = window.setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      inFlight.current?.abort();
    };
  }, [session, load]);

  const post = useCallback(async (body: { action: "read"; ids: string[] } | { action: "read-all" }) => {
    const res = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const { unread } = (await res.json()) as { unread: number };
      setFeed((f) => ({
        unread,
        items: (f?.items ?? []).map((n) =>
          body.action === "read-all" || body.ids.includes(n.id)
            ? { ...n, readAt: n.readAt ?? new Date().toISOString() }
            : n,
        ),
      }));
    }
  }, []);

  if (!session) return null;

  const unread = feed?.unread ?? 0;
  const items = feed?.items ?? [];
  const badge = unread > 99 ? "99+" : String(unread);

  return (
    <DropdownMenu onOpenChange={(open) => open && void load()}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="tabular absolute top-1.5 right-1.5 flex min-w-4.5 items-center justify-center rounded-full bg-deal px-1 text-[10px] leading-4.5 font-bold text-deal-foreground">
              {badge}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(92vw,22rem)] p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => void post({ action: "read-all" })}
            >
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <DropdownMenuSeparator className="mx-0 my-0" />
        <div className="max-h-96 overflow-y-auto py-1" aria-busy={feed === null}>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              {feed === null ? "Loading…" : "You're all caught up."}
            </p>
          ) : (
            items.map((n) => {
              const content = (
                <div className="flex w-full gap-3">
                  <span
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm leading-snug", !n.readAt && "font-semibold")}>{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">{formatRelative(n.createdAt)}</p>
                  </div>
                </div>
              );
              return (
                <DropdownMenuItem
                  key={n.id}
                  className="items-start px-3 py-2.5"
                  asChild={Boolean(n.href)}
                  onSelect={() => !n.readAt && void post({ action: "read", ids: [n.id] })}
                >
                  {n.href ? <Link href={n.href}>{content}</Link> : content}
                </DropdownMenuItem>
              );
            })
          )}
        </div>
        {features.auth && (
          <>
            <DropdownMenuSeparator className="mx-0 my-0" />
            <DropdownMenuItem asChild className="justify-center rounded-none py-2.5 text-sm font-medium text-primary">
              <Link href="/dashboard/notifications">View all notifications</Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
