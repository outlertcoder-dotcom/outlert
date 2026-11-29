"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LinkifiedText } from "@/components/ui/linkified-text";

/**
 * The channel header's description, YouTube-style: the first two lines (line breaks kept,
 * links clickable), and "…more" at the end of the clamp when there is more. "…more" opens the
 * About tab with the full text. Without `moreHref` (the settings preview) it is shown only.
 */
export function ChannelDescription({ text, name, moreHref }: { text: string; name: string; moreHref?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [clamped, setClamped] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Fires once on observe, then whenever the width changes.
    const ro = new ResizeObserver(() => setClamped(el.scrollHeight - el.clientHeight > 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  const more = "absolute right-0 bottom-0 bg-gradient-to-r from-transparent via-card via-40% to-card pl-12 text-sm leading-6 font-semibold text-foreground";
  return (
    <div className="relative min-w-0">
      <p ref={ref} className="line-clamp-2 text-sm leading-6 whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">
        <LinkifiedText text={text} focusable={false} />
      </p>
      {clamped ? (
        moreHref ? (
          <Link href={moreHref} scroll={false} className={`${more} rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}>
            …more<span className="sr-only"> about {name}</span>
          </Link>
        ) : (
          <span className={more} aria-hidden>
            …more
          </span>
        )
      ) : null}
    </div>
  );
}
