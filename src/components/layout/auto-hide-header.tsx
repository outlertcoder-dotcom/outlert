"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Don't hide until the page has scrolled past the header itself. */
const REVEAL_ZONE = 96;
/** Ignore tiny scroll jitters (trackpads, momentum). */
const MIN_DELTA = 6;

/**
 * Sticky header that slides away while the user scrolls down and comes back as soon as
 * they scroll up. It stays visible near the top of the page and while focus is inside it
 * (e.g. typing in search). Sets `data-header="hidden"` on <html> so sticky elements
 * (the side rail) can move up into the freed space.
 */
export function AutoHideHeader({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;

    function update() {
      frame = 0;
      const y = window.scrollY;
      const delta = y - lastY;
      if (Math.abs(delta) < MIN_DELTA) return;
      lastY = y;
      const focusInside = ref.current?.contains(document.activeElement) ?? false;
      setHidden(delta > 0 && y > REVEAL_ZONE && !focusInside);
    }

    function onScroll() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (hidden) document.documentElement.dataset.header = "hidden";
    else delete document.documentElement.dataset.header;
  }, [hidden]);

  return (
    <header
      ref={ref}
      // Keyboard users tabbing into the header always get it back.
      onFocus={() => setHidden(false)}
      className={className}
      data-hidden={hidden || undefined}
    >
      {children}
    </header>
  );
}
