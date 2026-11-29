"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";

export function ChannelDirectoryFilters({ q, category, sort, verified, categories, canSortNear }: { q?: string; category?: string; sort: "popular" | "new" | "near"; verified: boolean; categories: { slug: string; name: string }[]; canSortNear: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [term, setTerm] = useState(q ?? "");
  const [pending, start] = useTransition();
  const go = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: term.trim() || undefined, category, sort, verified: verified ? "1" : undefined, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    start(() => router.push(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false }));
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-2 transition-opacity", pending && "opacity-60")}>
      <form
        role="search"
        className="relative min-w-56 flex-1 sm:max-w-sm"
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: term.trim() || undefined });
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={60} placeholder="Search channels" aria-label="Search channels" className="h-9 w-full rounded-full border bg-card pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </form>
      <div className="w-48">
        <Combobox
          label="Category"
          options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
          value={category ?? ""}
          onChange={(slug) => go({ category: slug ?? undefined })}
          searchPlaceholder="Type a category"
          className="h-9 rounded-full"
        />
      </div>
      <label className="inline-flex h-9 items-center gap-2 rounded-full border bg-card px-3 text-sm">
        <input type="checkbox" checked={verified} onChange={(e) => go({ verified: e.target.checked ? "1" : undefined })} className="size-4 accent-[var(--primary)]" />
        Verified only
      </label>
      <Select value={sort} onChange={(e) => go({ sort: e.target.value })} aria-label="Sort channels" className="ml-auto h-9 w-auto rounded-full">
        {canSortNear ? <option value="near">Nearest</option> : null}
        <option value="popular">Most followed</option>
        <option value="new">Newest</option>
      </Select>
    </div>
  );
}
