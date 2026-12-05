"use client";

import { Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";

/** Header search. Plain GET form (works without JS); enhanced with client navigation. */
export function HeaderSearch({ className }: { className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      action="/search"
      method="get"
      className={cn("relative w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        if (!term) return input.current?.focus();
        router.push(`/search?q=${encodeURIComponent(term)}`);
        input.current?.blur();
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        name="q"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={100}
        placeholder="Search deals"
        aria-label="Search deals"
        autoComplete="off"
        enterKeyHint="search"
        className="h-9 w-full rounded-full border bg-muted/50 md:h-10 pr-10 pl-10 text-sm outline-none transition-colors placeholder:text-muted-foreground hover:bg-muted focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {q ? (
        <button type="button" onClick={() => { setQ(""); input.current?.focus(); }} className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-accent" aria-label="Clear search">
          <X className="size-4" />
        </button>
      ) : null}
    </form>
  );
}
