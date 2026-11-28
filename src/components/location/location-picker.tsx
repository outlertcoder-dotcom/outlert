"use client";

import { Globe, LoaderCircle, LocateFixed, MapPin, RotateCcw, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PICKER_COUNTRIES, pickerCountry } from "@/config/countries";
import { cn } from "@/lib/cn";
import { resetLocationAction, setEverywhereAction, setLocationAction, setLocationFromCoordsAction } from "@/server/modules/geo/actions";

export type PickerState = {
  label: string | null;
  source: "chosen" | "profile" | "ip" | null;
  everywhere: boolean;
  /** Viewer's current country; preselects the country dropdown. */
  countryCode?: string | null;
};

type PlaceResult = { city: string; region: string | null; countryCode: string; postalCode: string | null; lat: number; lng: number; label: string };

const SOURCE_HINT = {
  chosen: "You picked this location.",
  profile: "From your profile postal code.",
  ip: "Approximate, based on your connection.",
} as const;

/**
 * Header chip: "Near Austin, TX". Lets the visitor search a city or ZIP, use
 * their device location, browse everywhere, or go back to automatic.
 * The choice is stored in an httpOnly cookie; the page refreshes server-side.
 */
export function LocationPicker({ state, compact = false }: { state: PickerState; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState(() => pickerCountry(state.countryCode).code);
  const countryInfo = pickerCountry(country);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const [locating, setLocating] = useState(false);
  const listId = useId();
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      abort.current?.abort();
      const t = setTimeout(() => {
        setResults([]);
        setSearching(false);
      }, 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(async () => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      setSearching(true);
      try {
        const res = await fetch(`/api/geo/places?q=${encodeURIComponent(term)}&country=${country}`, {
          signal: ctrl.signal,
        });
        const json = (await res.json()) as { places?: PlaceResult[] };
        setResults(json.places ?? []);
        setActive(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setResults([]);
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [q, country]);

  const done = (message: string) => {
    setOpen(false);
    setQ("");
    toast.success(message, { id: "location" });
  };

  const choose = (p: PlaceResult) =>
    start(async () => {
      const r = await setLocationAction({ city: p.city, region: p.region, countryCode: p.countryCode, lat: p.lat, lng: p.lng });
      if (!r.ok) return void toast.error(r.message);
      done(`Showing deals near ${p.label}`);
    });

  const useDevice = () => {
    if (!("geolocation" in navigator)) return void toast.error("Your browser can't share its location. Search for a city instead.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        start(async () => {
          const r = await setLocationFromCoordsAction({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setLocating(false);
          if (!r.ok) return void toast.error(r.message);
          done(`Showing deals near ${[r.data.city, r.data.region].filter(Boolean).join(", ")}`);
        }),
      (err) => {
        setLocating(false);
        toast.error(err.code === err.PERMISSION_DENIED ? "Location permission was denied. Search for a city instead." : "Couldn't get your location. Try searching instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  };

  const everywhere = () =>
    start(async () => {
      const r = await setEverywhereAction();
      if (!r.ok) return void toast.error(r.message);
      done("Showing deals from everywhere");
    });

  const automatic = () =>
    start(async () => {
      const r = await resetLocationAction();
      if (!r.ok) return void toast.error(r.message);
      done("Location set to automatic");
    });

  const chipLabel = state.everywhere ? "Everywhere" : (state.label ?? "Set location");
  const busy = pending || locating;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "inline-flex h-9 max-w-[14rem] items-center gap-1.5 rounded-full border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact && "h-8 px-2.5 text-xs",
        )}
        aria-label={`Location: ${chipLabel}. Change location`}
      >
        {state.everywhere ? <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <MapPin className="size-4 shrink-0 text-primary" aria-hidden />}
        <span className="truncate">{chipLabel}</span>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-1.5rem))] p-0" aria-label="Choose location">
        <div className="border-b p-3">
          <p className="text-sm font-semibold">Show deals near</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state.everywhere ? "You're browsing deals from everywhere." : state.label && state.source ? `${state.label} · ${SOURCE_HINT[state.source]}` : "We couldn't tell where you are."}
          </p>
          <label className="mt-3 block">
            <span className="sr-only">Country</span>
            <select
              value={country}
              onChange={(e) => setCountry(pickerCountry(e.target.value).code)}
              className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {PICKER_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(i + 1, results.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && results[active]) {
                  e.preventDefault();
                  choose(results[active]);
                }
              }}
              placeholder={countryInfo.postalSearch ? "City or ZIP code" : "City"}
              aria-label={`Search ${countryInfo.postalSearch ? "city or ZIP code" : "city"} in ${countryInfo.name}`}
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls={listId}
              aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              className="h-10 w-full rounded-lg border bg-background pr-9 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
            {searching ? <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden /> : null}
          </div>
        </div>

        <ul id={listId} role="listbox" aria-label="Matching places" className="max-h-64 overflow-y-auto empty:hidden">
          {results.map((p, i) => (
            <li
              key={`${p.countryCode}-${p.region}-${p.city}-${p.postalCode ?? ""}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(p)}
              className={cn("flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm", i === active && "bg-accent")}
            >
              <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex-1 truncate">{p.label}</span>
              {p.postalCode ? <span className="text-xs tabular-nums text-muted-foreground">{p.postalCode}</span> : null}
            </li>
          ))}
        </ul>
        {q.trim().length >= 2 && !searching && results.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">No places match &ldquo;{q.trim()}&rdquo;.</p>
        ) : null}

        <div className="grid gap-0.5 border-t p-1.5">
          <MenuButton onClick={useDevice} disabled={busy} icon={locating ? <LoaderCircle className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}>
            Use my current location
          </MenuButton>
          {!state.everywhere ? (
            <MenuButton onClick={everywhere} disabled={busy} icon={<Globe className="size-4" />}>
              Show deals from everywhere
            </MenuButton>
          ) : null}
          {state.source === "chosen" || state.everywhere ? (
            <MenuButton onClick={automatic} disabled={busy} icon={<RotateCcw className="size-4" />}>
              Use automatic location
            </MenuButton>
          ) : null}
        </div>
        <p className="border-t px-3 py-2 text-[11px] leading-snug text-muted-foreground">
          Your location stays on this device and is only used to sort deals. Online deals are always shown.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function MenuButton({ icon, children, ...props }: React.ComponentProps<"button"> & { icon: React.ReactNode }) {
  return (
    <button
      type="button"
      className="flex h-10 items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-50"
      {...props}
    >
      <span className="text-muted-foreground" aria-hidden>
        {icon}
      </span>
      {children}
    </button>
  );
}
