import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

/** Plain GET form so filters work before JavaScript loads and live in the URL. */
export function ListFilters({ action, q, placeholder, selects }: { action: string; q?: string; placeholder: string; selects: { name: string; label: string; value?: string; options: { value: string; label: string }[] }[] }) {
  return (
    <form action={action} method="get" role="search" className="flex flex-wrap items-end gap-2">
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground">
        Search
        <span className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder={placeholder} className="pl-9" />
        </span>
      </label>
      {selects.map((s) => (
        <label key={s.name} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          {s.label}
          <Select name={s.name} defaultValue={s.value ?? ""} className="w-40">
            <option value="">All</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </label>
      ))}
      <Button type="submit" variant="outline">
        Apply
      </Button>
    </form>
  );
}

export const cap = (s: string) => s[0] + s.slice(1).toLowerCase().replace(/_/g, " ");
export const qs = (params: Record<string, string | number | undefined>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
};
