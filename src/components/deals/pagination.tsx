import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/** Crawlable numbered pagination (real links, rel=prev/next). */
export function Pagination({ page, pageCount, hrefFor }: { page: number; pageCount: number; hrefFor: (p: number) => string }) {
  if (pageCount <= 1) return null;
  const pages = new Set([1, pageCount, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pageCount));
  const list = [...pages].sort((a, b) => a - b);
  const item = "inline-flex h-10 min-w-10 items-center justify-center rounded-lg border bg-card px-3 text-sm font-medium tabular-nums hover:bg-accent";
  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-1.5 pt-4">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" className={item} aria-label="Previous page">
          <ChevronLeft className="size-4" aria-hidden /> <span className="hidden sm:inline">Previous</span>
        </Link>
      ) : null}
      {list.map((p, i) => (
        <span key={p} className="flex items-center gap-1.5">
          {i > 0 && p - (list[i - 1] ?? p) > 1 ? <span className="px-1 text-muted-foreground">…</span> : null}
          <Link href={hrefFor(p)} aria-current={p === page ? "page" : undefined} className={cn(item, p === page && "border-primary bg-primary text-primary-foreground hover:bg-primary")}>
            {p}
          </Link>
        </span>
      ))}
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} rel="next" className={item} aria-label="Next page">
          <span className="hidden sm:inline">Next</span> <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </nav>
  );
}
