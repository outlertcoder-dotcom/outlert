"use client";

import { useCallback, useRef, type Ref } from "react";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";

/** A city as returned by GET /api/geo/cities. */
export type CityChoice = { id: number; name: string; region: string | null; regionCode: string | null; countryCode: string; lat: number; lng: number; timezone: string };

/** City picker for one country, backed by the City table (GET /api/geo/cities). Disabled until a country is chosen. */
export function CityCombobox({
  id,
  countryCode,
  value,
  onChange,
  label = "City",
  disabled,
  invalid,
  describedBy,
  clearable,
  ref,
}: {
  id?: string;
  countryCode: string | null | undefined;
  value: CityChoice | null;
  onChange: (city: CityChoice | null) => void;
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  clearable?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  const known = useRef(new Map<string, CityChoice>());

  const load = useCallback(
    async (q: string, signal: AbortSignal): Promise<ComboboxOption[]> => {
      if (!countryCode) return [];
      const res = await fetch(`/api/geo/cities?country=${countryCode}&q=${encodeURIComponent(q)}`, { signal });
      if (!res.ok) throw new Error(`cities ${res.status}`);
      const { cities } = (await res.json()) as { cities: CityChoice[] };
      for (const c of cities) known.current.set(String(c.id), c);
      return cities.map((c) => ({ value: String(c.id), label: c.name, description: c.region ?? undefined }));
    },
    [countryCode],
  );

  return (
    <Combobox
      id={id}
      ref={ref}
      label={label}
      value={value ? String(value.id) : null}
      selectedOption={value ? { value: String(value.id), label: value.name, description: value.region ?? undefined } : null}
      onChange={(v) => onChange(v ? (known.current.get(v) ?? null) : null)}
      loadOptions={load}
      loadKey={countryCode ?? ""}
      placeholder={countryCode ? "Choose a city" : "Choose a country first"}
      searchPlaceholder="Type a city name"
      emptyMessage={(q) => (q ? `No cities match “${q}”.` : "We don't have a city list for this country yet.")}
      disabled={disabled || !countryCode}
      invalid={invalid}
      describedBy={describedBy}
      clearable={clearable}
      clearLabel="Clear city"
    />
  );
}
