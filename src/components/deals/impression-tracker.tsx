"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Reports card impressions (≥50% visible for ≥1 s) to /api/events in small
 * batches. One observer per list; each card is reported once per page view.
 * Uses sendBeacon on page hide so nothing is lost on navigation.
 */
type Pending = { type: "IMPRESSION"; dealId: string; surface?: string; position?: number };
const queue: Pending[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(useBeacon = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (queue.length === 0) return;
  const body = JSON.stringify({ events: queue.splice(0, 50) });
  if (useBeacon && navigator.sendBeacon) navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
  else void fetch("/api/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => undefined);
  if (queue.length) flush(useBeacon);
}

function enqueue(e: Pending) {
  queue.push(e);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(() => flush(), 4000);
}

if (typeof window !== "undefined") {
  addEventListener("pagehide", () => flush(true));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush(true));
}

export function ImpressionTracker({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !("IntersectionObserver" in window)) return;
    const seen = new Set<string>();
    const timers = new Map<Element, ReturnType<typeof setTimeout>>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const id = el.dataset.dealId;
          if (!id || seen.has(id)) continue;
          if (entry.isIntersecting) {
            timers.set(
              el,
              setTimeout(() => {
                seen.add(id);
                io.unobserve(el);
                enqueue({ type: "IMPRESSION", dealId: id, surface: el.dataset.surface, position: el.dataset.position ? Number(el.dataset.position) : undefined });
              }, 1000),
            );
          } else {
            clearTimeout(timers.get(el));
            timers.delete(el);
          }
        }
      },
      { threshold: 0.5 },
    );
    root.querySelectorAll("[data-deal-id]").forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
