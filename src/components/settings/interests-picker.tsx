"use client";

import { Check, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_INTERESTS } from "@/lib/validation/account";
import { setInterestsAction } from "@/server/modules/account/actions";

type Cat = { id: string; name: string; icon: string | null; children: { id: string; name: string }[] };

/** Toggle chips for top-level categories and their subcategories. Saved explicitly. */
export function InterestsPicker({ categories, initial }: { categories: Cat[]; initial: string[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set(initial));
  const [saved, setSaved] = useState<string[]>(initial);
  const [pending, start] = useTransition();
  const dirty = selected.size !== saved.length || saved.some((id) => !selected.has(id));

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else if (next.size >= MAX_INTERESTS) toast.info(`You can pick up to ${MAX_INTERESTS}.`);
      else next.add(id);
      return next;
    });
  }

  function save() {
    start(async () => {
      const ids = [...selected];
      const r = await setInterestsAction({ categoryIds: ids });
      if (!r.ok) return void toast.error(r.message);
      setSaved(ids);
      toast.success(ids.length ? `Saved ${ids.length} interest${ids.length === 1 ? "" : "s"}` : "Interests cleared");
    });
  }

  const chip = (id: string, label: string, icon?: string | null, strong?: boolean) => {
    const on = selected.has(id);
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => toggle(id)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          on
            ? "border-primary bg-primary text-primary-foreground"
            : "bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary-soft",
          strong && "font-medium",
        )}
      >
        {on ? (
          <Check className="size-3.5" aria-hidden />
        ) : icon !== undefined ? (
          <CategoryIcon icon={icon} className="size-3.5" />
        ) : null}
        {label}
      </button>
    );
  };

  return (
    <div>
      <div className="flex flex-col gap-5">
        {categories.map((c) => (
          <div key={c.id}>
            <div className="flex flex-wrap gap-2">
              {chip(c.id, c.name, c.icon, true)}
              {c.children.map((ch) => chip(ch.id, ch.name))}
            </div>
          </div>
        ))}
      </div>
      <div className="sticky bottom-20 mt-6 flex items-center justify-between gap-3 rounded-lg border bg-card/95 p-3 backdrop-blur md:bottom-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {selected.size} of {MAX_INTERESTS} selected
        </p>
        <Button onClick={save} disabled={!dirty || pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Save interests
        </Button>
      </div>
    </div>
  );
}
