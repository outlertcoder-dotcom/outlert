import { Fragment } from "react";
import { linkifyParts } from "@/lib/linkify";

/**
 * Plain user text with web links and emails made clickable (never HTML). Links open in a new
 * tab with rel="nofollow ugc noopener noreferrer". `focusable={false}` keeps links in a clamped
 * preview out of the tab order (the full text is one click away).
 */
export function LinkifiedText({ text, focusable = true }: { text: string; focusable?: boolean }) {
  return (
    <>
      {linkifyParts(text).map((p, i) =>
        p.kind === "text" ? (
          <Fragment key={i}>{p.text}</Fragment>
        ) : (
          <a
            key={i}
            href={p.href}
            {...(p.kind === "url" ? { target: "_blank", rel: "nofollow ugc noopener noreferrer" } : { rel: "nofollow" })}
            tabIndex={focusable ? undefined : -1}
            className="font-medium text-primary underline-offset-2 [overflow-wrap:anywhere] hover:underline"
          >
            {p.text}
          </a>
        ),
      )}
    </>
  );
}
