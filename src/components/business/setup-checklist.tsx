import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

export function SetupChecklist({ items, done, total, compact = false }: { items: { id: string; label: string; done: boolean; href: string }[]; done: number; total: number; compact?: boolean }) {
  const pct = Math.round((done / total) * 100);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label="Channel setup progress">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm font-medium tabular-nums">
          {done}/{total}
        </span>
      </div>
      <ul className={cn("grid gap-1", !compact && "sm:grid-cols-2")}>
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.href} className={cn("group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted", i.done && "text-muted-foreground")}>
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", i.done ? "border-success bg-success text-white" : "border-border")} aria-hidden>
                {i.done ? <Check className="size-3.5" /> : null}
              </span>
              <span className={cn("flex-1", i.done && "line-through")}>{i.label}</span>
              <span className="sr-only">{i.done ? "(done)" : "(to do)"}</span>
              {!i.done ? <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
