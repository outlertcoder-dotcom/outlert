"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Horizontal rail with previous/next buttons on pointer devices (touch and keyboard scroll natively). Buttons appear
 * only when there is more to see in that direction. `label` names the list for screen readers.
 */
export function RailScroller({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [measure]);

  const page = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.9, behavior: "smooth" });

  const btn =
    "absolute top-[36%] z-20 hidden size-10 -translate-y-1/2 place-items-center rounded-full border bg-card text-foreground shadow-md transition hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none pointer-fine:grid";

  return (
    <div className="relative">
      <ul ref={ref} aria-label={label} className={className}>
        {children}
      </ul>
      {!edges.start ? (
        <button type="button" onClick={() => page(-1)} className={cn(btn, "-left-3")} aria-label={`Previous ${label}`}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
      ) : null}
      {!edges.end ? (
        <button type="button" onClick={() => page(1)} className={cn(btn, "-right-3")} aria-label={`More ${label}`}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
