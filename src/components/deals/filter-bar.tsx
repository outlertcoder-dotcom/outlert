"use client";

import { Clock, Globe, MapPin, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { categoryOptions } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { activeFilterCount, DEAL_TYPE_LABELS, filtersToQuery, RADII, SORT_LABELS, type Filters, type Sort } from "@/lib/deals/filters";

export type CategoryOption = { slug: string; name: string; children: { slug: string; name: string }[] };

/**
 * Sort + quick toggles + a full filter sheet. Every state lives in the URL, so
 * results are shareable, back/forward works, and pages render on the server.
 */
export function FilterBar({
  filters,
  sort,
  categories,
  lockedCategory,
  near,
  showRelevance = false,
}: {
  filters: Filters;
  sort: Sort;
  categories: CategoryOption[];
  /** On a category page the category is the page itself, not a filter. */
  lockedCategory?: boolean;
  near: { label: string | null; active: boolean; unit: "mi" | "km" };
  showRelevance?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const go = (next: Partial<Filters>) => start(() => router.push(`${pathname}${filtersToQuery({ ...filters, ...next, page: undefined })}`, { scroll: false }));
  const count = activeFilterCount(lockedCategory ? { ...filters, category: undefined } : filters);
  const sorts = (Object.keys(SORT_LABELS) as Sort[]).filter((s) => s !== "relevance" || showRelevance);

  return (
    <div className={cn("-mx-4 flex scrollbar-none items-center gap-2 overflow-x-auto px-4 py-0.5 transition-opacity sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0", pending && "opacity-60")} aria-busy={pending}>
      {near.label ? (
        <div className="inline-flex shrink-0 rounded-full border bg-card p-0.5" role="group" aria-label="Where">
          <Chip active={near.active} onClick={() => go({ scope: "near" })}>
            <MapPin className="size-3.5" aria-hidden /> Near {near.label.split(",")[0]}
          </Chip>
          <Chip active={!near.active} onClick={() => go({ scope: "everywhere", radius: undefined })}>
            <Globe className="size-3.5" aria-hidden /> Everywhere
          </Chip>
        </div>
      ) : null}
      <div className="inline-flex shrink-0 rounded-full border bg-card p-0.5" role="group" aria-label="How to get it">
        <Chip active={!filters.how} onClick={() => go({ how: undefined })}>All</Chip>
        <Chip active={filters.how === "local"} onClick={() => go({ how: "local" })}>Local</Chip>
        <Chip active={filters.how === "online"} onClick={() => go({ how: "online" })}>Online</Chip>
      </div>

      <div className="inline-flex shrink-0 rounded-full border bg-card p-0.5">
        <Chip active={sort === "ending"} onClick={() => go({ sort: sort === "ending" ? undefined : "ending" })}>
          <Clock className="size-3.5" aria-hidden /> Ending soon
        </Chip>
      </div>
      <FilterSheet filters={filters} sort={sort} sorts={sorts} categories={categories} lockedCategory={lockedCategory} count={count} near={near} onApply={go} />

      {/* Phones: sort lives in the Filters sheet so the bar stays one row. */}
      <label className="ml-auto hidden items-center gap-2 text-sm sm:flex">
        <span className="hidden text-muted-foreground sm:inline">Sort</span>
        <Select value={sort} onChange={(e) => go({ sort: e.target.value as Sort })} aria-label="Sort deals" className="h-9 w-auto min-w-36 rounded-full">
          {sorts.map((s) => (
            <option key={s} value={s}>
              {SORT_LABELS[s]}
            </option>
          ))}
        </Select>
      </label>

      {count > 0 ? (
        <button type="button" onClick={() => go({ type: undefined, minPrice: undefined, maxPrice: undefined, minDiscount: undefined, within: undefined, how: undefined, ...(lockedCategory ? {} : { category: undefined }) })} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="size-3.5" aria-hidden /> Clear filters
        </button>
      ) : null}
    </div>
  );
}

function Chip({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

function FilterSheet({ filters, sort, sorts, categories, lockedCategory, count, near, onApply }: { filters: Filters; sort: Sort; sorts: Sort[]; categories: CategoryOption[]; lockedCategory?: boolean; count: number; near: { label: string | null; active: boolean; unit: "mi" | "km" }; onApply: (f: Partial<Filters>) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setDraft(filters);
      }}
    >
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="shrink-0 rounded-full">
          <SlidersHorizontal aria-hidden /> Filters
          {count > 0 ? <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground tabular-nums">{count}</span> : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 sm:w-96">
        <SheetHeader className="border-b">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Narrow down deals. Prices are provided by sellers.</SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-1 flex-col overflow-y-auto"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            onApply(draft);
          }}
        >
          <div className="flex flex-col gap-5 p-4">
            <div className="sm:hidden">
              <Field label="Sort by">
                <Select value={draft.sort ?? sort} onChange={(e) => set("sort", e.target.value as Sort)}>
                  {sorts.map((s) => (
                    <option key={s} value={s}>
                      {SORT_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {!lockedCategory ? (
              <Field label="Category">
                <Combobox
                  label="Category"
                  options={[{ value: "", label: "All categories" }, ...categoryOptions(categories.map((c) => ({ ...c, id: c.slug, children: c.children.map((ch) => ({ ...ch, id: ch.slug })) })), { general: (n) => `All ${n}` })]}
                  value={draft.category ?? ""}
                  onChange={(slug) => set("category", slug ?? undefined)}
                  searchPlaceholder="Type a category"
                />
              </Field>
            ) : null}
            <Field label="Type of deal">
              <Select value={draft.type ?? ""} onChange={(e) => set("type", (e.target.value || undefined) as Filters["type"])}>
                <option value="">Any type</option>
                {Object.entries(DEAL_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            {near.label && near.active ? (
              <Field label="Distance for local deals">
                <Select value={String(draft.radius ?? 50)} onChange={(e) => set("radius", Number(e.target.value) as Filters["radius"])}>
                  {RADII.map((r) => (
                    <option key={r} value={r}>
                      Within {near.unit === "km" ? Math.round(r * 1.609) : r} {near.unit}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Deal price</legend>
              <div className="flex items-center gap-2">
                <input inputMode="decimal" type="number" min={0} placeholder="Min" aria-label="Minimum price" value={draft.minPrice ?? ""} onChange={(e) => set("minPrice", num(e.target.value))} className="h-10 w-full rounded-md border bg-card px-3 text-sm" />
                <span className="text-muted-foreground" aria-hidden>
                  –
                </span>
                <input inputMode="decimal" type="number" min={0} placeholder="Max" aria-label="Maximum price" value={draft.maxPrice ?? ""} onChange={(e) => set("maxPrice", num(e.target.value))} className="h-10 w-full rounded-md border bg-card px-3 text-sm" />
              </div>
            </fieldset>
            <Field label="Minimum discount">
              <Select value={String(draft.minDiscount ?? "")} onChange={(e) => set("minDiscount", num(e.target.value))}>
                <option value="">Any discount</option>
                {[10, 25, 40, 50, 70].map((p) => (
                  <option key={p} value={p}>
                    {p}% off or more
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Posted">
              <Select value={draft.within ?? ""} onChange={(e) => set("within", (e.target.value || undefined) as Filters["within"])}>
                <option value="">Any time</option>
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </Select>
            </Field>
          </div>
          <div className="sticky bottom-0 mt-auto flex gap-2 border-t bg-background p-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setDraft({ ...filters, category: lockedCategory ? filters.category : undefined, type: undefined, minPrice: undefined, maxPrice: undefined, minDiscount: undefined, within: undefined, radius: undefined })}>
              Reset
            </Button>
            <Button type="submit" className="flex-1">
              Show deals
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
