/** Ranked horizontal bars (single hue). Values are always printed; no color-only meaning. */
export function BarList({ items, total, empty = "No data yet.", label }: { items: { label: string; n: number; href?: string }[]; total?: number; empty?: string; label: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...items.map((i) => i.n), 1);
  const sum = total ?? items.reduce((n, i) => n + i.n, 0);
  return (
    <ul className="flex flex-col gap-1.5" aria-label={label}>
      {items.map((i) => (
        <li key={i.label} className="relative flex items-center justify-between gap-3 overflow-hidden rounded-md px-2.5 py-1.5 text-sm">
          <span className="absolute inset-y-0 left-0 rounded-md bg-primary/12" style={{ width: `${(i.n / max) * 100}%` }} aria-hidden />
          <span className="relative min-w-0 truncate">{i.href ? <a href={i.href} className="hover:underline">{i.label}</a> : i.label}</span>
          <span className="relative shrink-0 tabular-nums">
            {i.n.toLocaleString("en-US")}
            <span className="ml-1.5 text-xs text-muted-foreground">{sum ? `${Math.round((i.n / sum) * 100)}%` : ""}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
