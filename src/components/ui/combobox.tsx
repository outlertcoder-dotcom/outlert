"use client";

import { Check, ChevronsUpDown, LoaderCircle, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { PickerPanel } from "@/components/ui/picker-panel";
import { cn } from "@/lib/cn";
import { foldForSearch } from "@/lib/geo";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Shown at the right of the option ("Texas", "GMT+04:00"). Searchable. */
  description?: string;
  /** Extra words that match a search but aren't shown ("UAE", "PKT"). */
  keywords?: string;
  group?: string;
  disabled?: boolean;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Accent- and case-insensitive ranking ("dubai" finds "Dubaï"): label prefix, word prefix,
 * anywhere in the label, then description / keywords. Ties keep the original order.
 */
export function filterOptions(options: ComboboxOption[], query: string): ComboboxOption[] {
  const q = foldForSearch(query);
  if (!q) return options;
  const word = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(q)}`, "u");
  const scored: { o: ComboboxOption; s: number; i: number }[] = [];
  options.forEach((o, i) => {
    const label = foldForSearch(o.label);
    const rest = foldForSearch(`${o.description ?? ""} ${o.keywords ?? ""}`);
    const s = label.startsWith(q) ? 0 : word.test(label) ? 1 : label.includes(q) ? 2 : word.test(rest) ? 3 : rest.includes(q) ? 4 : -1;
    if (s >= 0) scored.push({ o, s, i });
  });
  return scored.sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.o);
}

function arrange(list: ComboboxOption[], groupOrder: string[]) {
  const by = new Map<string, ComboboxOption[]>();
  for (const o of list) by.set(o.group ?? "", [...(by.get(o.group ?? "") ?? []), o]);
  return [...by.keys()].sort((a, b) => groupOrder.indexOf(a) - groupOrder.indexOf(b)).map((g) => ({ group: g || null, items: by.get(g)! }));
}

/**
 * Searchable select for long lists (countries, cities, time zones, categories, currencies).
 * Short fixed lists stay native <select>s. Button trigger + search box + listbox (ARIA 1.2
 * combobox pattern with aria-activedescendant); popover on desktop, bottom sheet on phones.
 *
 * Static: pass `options` (filtered here). Async: pass `loadOptions(query, signal)` (the server
 * filters; empty query = suggestions) and `selectedOption` so the current value has a label
 * before the list loads. Change `loadKey` to reload (e.g. when the country changes).
 * Works with React Hook Form's Controller: value / onChange / onBlur / ref.
 */
export function Combobox({
  id: idProp,
  label,
  value,
  onChange,
  onBlur,
  options,
  loadOptions,
  loadKey,
  selectedOption,
  placeholder = "Select…",
  searchPlaceholder = "Type to search",
  emptyMessage = "No results",
  disabled,
  invalid,
  describedBy,
  clearable,
  clearLabel = "Clear",
  className,
  ref,
}: {
  id?: string;
  /** Plain-text name of the field (screen readers, the sheet title, the search box). */
  label: string;
  value: string | null | undefined;
  onChange: (value: string | null, option: ComboboxOption | null) => void;
  onBlur?: () => void;
  options?: ComboboxOption[];
  loadOptions?: (query: string, signal: AbortSignal) => Promise<ComboboxOption[]>;
  loadKey?: string;
  selectedOption?: ComboboxOption | null;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string | ((query: string) => string);
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  clearable?: boolean;
  clearLabel?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const listId = `${id}-listbox`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<{ key: string; items: ComboboxOption[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<ComboboxOption | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const loader = useRef(loadOptions);
  useEffect(() => {
    loader.current = loadOptions;
  });

  const async = Boolean(loadOptions);
  const remoteKey = `${loadKey ?? ""}|${query.trim()}`;

  useEffect(() => {
    if (!open || !loader.current) return;
    const ctrl = new AbortController();
    const t = setTimeout(
      async () => {
        setLoading(true);
        setFailed(false);
        try {
          const items = await loader.current!(query.trim(), ctrl.signal);
          if (ctrl.signal.aborted) return;
          setRemote({ key: remoteKey, items });
          setActive(Math.max(0, items.findIndex((o) => o.value === value)));
        } catch {
          if (!ctrl.signal.aborted) setFailed(true);
        } finally {
          if (!ctrl.signal.aborted) setLoading(false);
        }
      },
      query.trim() ? 200 : 0,
    );
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // `value` only positions the highlight; it must not trigger a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, remoteKey]);

  const source = useMemo(() => (async ? (remote?.items ?? []) : (options ?? [])), [async, remote, options]);
  const groupOrder = useMemo(() => [...new Set(source.map((o) => o.group ?? ""))], [source]);
  const sections = useMemo(() => arrange(async ? source : filterOptions(source, query), groupOrder), [async, source, query, groupOrder]);
  const flat = sections.flatMap((s) => s.items);
  const selected =
    value === null || value === undefined || value === ""
      ? (source.find((o) => o.value === "") ?? null)
      : (source.find((o) => o.value === value) ?? (picked?.value === value ? picked : null) ?? (selectedOption?.value === value ? selectedOption : null));

  // Keep the highlighted option visible by scrolling the list only (scrollIntoView would also
  // pan the page on phones while the sheet slides in).
  useEffect(() => {
    if (!open) return;
    const list = document.getElementById(listId);
    const el = document.getElementById(`${id}-opt-${active}`);
    if (!list || !el) return;
    const l = list.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < l.top) list.scrollTop -= l.top - r.top;
    else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
  }, [active, open, id, listId]);

  function setOpenState(next: boolean, seed = "") {
    setOpen(next);
    setQuery(seed);
    if (next) {
      const i = flat.findIndex((o) => o.value === (value ?? ""));
      setActive(seed ? 0 : Math.max(0, i));
    } else onBlur?.();
  }

  function choose(o: ComboboxOption) {
    if (o.disabled) return;
    setPicked(o);
    onChange(o.value === "" ? null : o.value, o);
    setOpenState(false);
  }

  function move(delta: 1 | -1) {
    if (flat.length === 0) return;
    let i = active;
    for (let n = 0; n < flat.length; n++) {
      i = (i + delta + flat.length) % flat.length;
      if (!flat[i]?.disabled) break;
    }
    setActive(i);
  }

  const empty = !loading && flat.length === 0;
  const status = loading && flat.length === 0 ? "Loading…" : failed ? "Couldn't load the list. Check your connection and try again." : empty ? (typeof emptyMessage === "function" ? emptyMessage(query.trim()) : emptyMessage) : null;

  const trigger = (
    <button
      ref={ref}
      type="button"
      id={id}
      disabled={disabled}
      aria-labelledby={`${id}-name ${id}-value`}
      aria-describedby={describedBy}
      data-invalid={invalid || undefined}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setOpenState(true);
        } else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // Typing on the closed field starts a search, like a native select.
          e.preventDefault();
          setOpenState(true, e.key);
        }
      }}
      className={cn(
        "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:border-destructive md:text-sm",
        className,
      )}
    >
      <span hidden id={`${id}-name`}>
        {label}
      </span>
      <span id={`${id}-value`} className={cn("w-0 min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
        {selected?.label ?? placeholder}
      </span>
      <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );

  return (
    <PickerPanel open={open} onOpenChange={(o) => setOpenState(o)} trigger={trigger} title={label} onOpen={() => input.current?.focus({ preventScroll: true })}>
      <div className="flex max-h-[min(26rem,75dvh,var(--radix-popover-content-available-height,75dvh))] min-h-0 flex-col">
        <div className="relative border-b p-2">
          <Search className="pointer-events-none absolute top-1/2 left-5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            ref={input}
            role="combobox"
            aria-label={`Search ${label.toLowerCase()}`}
            aria-expanded={!empty}
            aria-controls={empty ? undefined : listId}
            aria-autocomplete="list"
            aria-activedescendant={flat[active] ? `${id}-opt-${active}` : undefined}
            value={query}
            placeholder={searchPlaceholder}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                move(1);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                move(-1);
              } else if (e.key === "Home" && flat.length) {
                e.preventDefault();
                setActive(flat.findIndex((o) => !o.disabled));
              } else if (e.key === "End" && flat.length) {
                e.preventDefault();
                setActive(flat.length - 1 - [...flat].reverse().findIndex((o) => !o.disabled));
              } else if (e.key === "Enter") {
                e.preventDefault();
                const o = flat[active];
                if (o) choose(o);
              } else if (e.key === "Tab") setOpenState(false);
            }}
            className="h-10 w-full rounded-lg border border-input bg-background pr-9 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          />
          {loading ? <LoaderCircle className="absolute top-1/2 right-5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden /> : null}
        </div>
        {flat.length > 0 ? (
          <div id={listId} role="listbox" aria-label={label} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
            {sections.map((s) => {
              const items = s.items.map((o) => {
                const i = flat.indexOf(o);
                const isSelected = (value ?? "") === o.value;
                return (
                  <div
                    key={`${o.group ?? ""}-${o.value}`}
                    id={`${id}-opt-${i}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={o.disabled || undefined}
                    data-active={i === active || undefined}
                    onMouseMove={() => i !== active && setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm data-[active]:bg-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                  >
                    <Check className={cn("size-4 shrink-0 text-primary", !isSelected && "invisible")} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.description ? <span className="shrink-0 text-xs text-muted-foreground">{o.description}</span> : null}
                  </div>
                );
              });
              if (!s.group) return items;
              const gid = `${id}-g-${groupOrder.indexOf(s.group)}`;
              return (
                <div key={gid} role="group" aria-labelledby={gid}>
                  <div id={gid} role="presentation" className="px-2.5 pt-2.5 pb-1 text-xs font-semibold text-muted-foreground">
                    {s.group}
                  </div>
                  {items}
                </div>
              );
            })}
          </div>
        ) : null}
        <p role="status" aria-live="polite" className={cn("px-4 text-sm text-muted-foreground", status ? "py-4" : "sr-only")}>
          {status ?? `${flat.length} result${flat.length === 1 ? "" : "s"}`}
        </p>
        {clearable && selected ? (
          <div className="border-t p-1.5">
            <button
              type="button"
              onClick={() => {
                onChange(null, null);
                setOpenState(false);
              }}
              className="flex h-10 w-full items-center rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              {clearLabel}
            </button>
          </div>
        ) : null}
      </div>
    </PickerPanel>
  );
}

/**
 * Uncontrolled combobox for plain GET forms (admin filters): keeps its own value and submits
 * it under `name` through a hidden input, so filters keep working as ordinary form fields.
 */
export function FormCombobox({ name, defaultValue, ...props }: Omit<Parameters<typeof Combobox>[0], "value" | "onChange"> & { name: string; defaultValue?: string | null }) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <>
      <Combobox {...props} value={value} onChange={(v) => setValue(v ?? "")} />
      <input type="hidden" name={name} value={value} />
    </>
  );
}
