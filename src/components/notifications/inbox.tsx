"use client";

import { CheckCheck, Inbox as InboxIcon, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { NotificationIcon } from "@/components/notifications/notification-icon";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/time";
import { markAllNotificationsReadAction, markNotificationsReadAction } from "@/server/modules/account/actions";
import type { NotificationDTO } from "@/server/modules/notifications/types";

type Page = { items: NotificationDTO[]; nextCursor: string | null };

/** Full inbox: All / Unread filter, mark read (single + all), cursor pagination. */
export function Inbox({
  initial,
  initialUnread,
  timeZone,
}: {
  initial: Page;
  initialUnread: number;
  timeZone?: string;
}) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [pages, setPages] = useState<Record<"all" | "unread", Page | null>>({ all: initial, unread: null });
  const [unread, setUnread] = useState(initialUnread);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();

  const current = pages[filter];
  const visible = current ? current.items.filter((n) => filter === "all" || !n.readAt) : [];

  async function load(which: "all" | "unread", cursor?: string) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: "20",
        ...(which === "unread" ? { unread: "1" } : {}),
        ...(cursor ? { cursor } : {}),
      });
      const res = await fetch(`/api/notifications?${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Page & { unread: number };
      setUnread(data.unread);
      setPages((p) => ({
        ...p,
        [which]:
          cursor && p[which] ? { items: [...p[which]!.items, ...data.items], nextCursor: data.nextCursor } : data,
      }));
    } catch {
      toast.error("Couldn't load notifications. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function switchTo(which: "all" | "unread") {
    setFilter(which);
    if (!pages[which]) void load(which);
  }

  function markLocal(ids: string[] | "all") {
    const now = new Date().toISOString();
    setPages((p) => {
      const upd = (pg: Page | null) =>
        pg && {
          ...pg,
          items: pg.items.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)),
        };
      return { all: upd(p.all), unread: upd(p.unread) };
    });
  }

  function markOne(n: NotificationDTO) {
    if (n.readAt) return;
    markLocal([n.id]);
    setUnread((u) => Math.max(0, u - 1));
    startTransition(async () => {
      const r = await markNotificationsReadAction({ ids: [n.id] });
      if (!r.ok) toast.error(r.message);
    });
  }

  function markAll() {
    markLocal("all");
    setUnread(0);
    startTransition(async () => {
      const r = await markAllNotificationsReadAction();
      if (!r.ok) toast.error(r.message);
      else toast.success("All caught up");
    });
  }

  return (
    <div className="rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div role="tablist" aria-label="Filter notifications" className="inline-flex rounded-lg bg-muted p-1">
          {(["all", "unread"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => switchTo(f)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                filter === f ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f === "all" ? "All" : `Unread${unread ? ` (${unread})` : ""}`}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={markAll} disabled={unread === 0 || pending}>
          <CheckCheck /> Mark all as read
        </Button>
      </div>

      {!current ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-muted-foreground" role="img" aria-label="Loading" />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          className="m-5 border-0"
          icon={InboxIcon}
          title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
          description={
            filter === "unread" ? "You're all caught up." : "Follow channels and save deals to get updates here."
          }
        />
      ) : (
        <ul className="divide-y" aria-live="polite">
          {visible.map((n) => {
            const body = (
              <>
                <NotificationIcon type={n.type} />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm leading-snug", !n.readAt && "font-semibold")}>{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
                  <time
                    dateTime={n.createdAt}
                    title={formatDateTime(n.createdAt, { timeZone })}
                    className="mt-1 block text-xs text-muted-foreground"
                  >
                    {formatRelative(n.createdAt)}
                  </time>
                </div>
                {!n.readAt && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </>
            );
            const cls = cn(
              "flex w-full gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/60 sm:px-5",
              !n.readAt && "bg-primary-soft/30",
            );
            return (
              <li key={n.id}>
                {n.href ? (
                  <Link href={n.href} className={cls} onClick={() => markOne(n)}>
                    {body}
                  </Link>
                ) : (
                  <button type="button" className={cls} onClick={() => markOne(n)}>
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {current?.nextCursor && (
        <div className="border-t p-3 text-center">
          <Button variant="ghost" onClick={() => load(filter, current.nextCursor!)} disabled={loading}>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
