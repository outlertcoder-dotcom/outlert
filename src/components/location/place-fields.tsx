"use client";

import { useEffect, useState } from "react";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { CityCombobox, type CityChoice } from "@/components/location/city-combobox";
import { CountryCombobox } from "@/components/location/country-combobox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { postalCodeLabel, regionLabel, usesPostalCode } from "@/lib/geo";

/** The location fields every address form shares (channel setup, channel settings). */
export type PlaceFormValues = { countryCode: string; cityId: number | null; city: string; region: string; postalCode: string };

/**
 * Country (combobox) → City (async combobox for that country, disabled until a country is
 * chosen) → region filled in from the city (read-only) → postal code only where countries use
 * them ("ZIP code" in the US). Countries without a city list fall back to typed fields.
 */
export function PlaceFields({
  form,
  initialCity,
  onCityChange,
  postalHint,
}: {
  form: UseFormReturn<PlaceFormValues>;
  initialCity: CityChoice | null;
  onCityChange?: (city: CityChoice | null) => void;
  postalHint?: string;
}) {
  const country = useWatch({ control: form.control, name: "countryCode" });
  const [city, setCity] = useState<CityChoice | null>(initialCity);
  const [listFor, setListFor] = useState<{ country: string; has: boolean } | null>(null);
  const errors = form.formState.errors;

  // Does this country have a city list? (Every country does in production; dev fixtures cover six.)
  useEffect(() => {
    if (!country) return;
    const ctrl = new AbortController();
    fetch(`/api/geo/cities?country=${country}&limit=1`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { cities: [{}] }))
      .then((j: { cities: unknown[] }) => setListFor({ country, has: j.cities.length > 0 }))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [country]);
  const typed = listFor?.country === country && !listFor.has;

  const pickCity = (c: CityChoice | null) => {
    setCity(c);
    form.setValue("cityId", c?.id ?? null, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
    form.setValue("city", c?.name ?? "", { shouldDirty: true });
    form.setValue("region", c?.region ?? "", { shouldDirty: true });
    onCityChange?.(c);
  };

  const cityError = errors.cityId?.message ?? errors.city?.message;
  return (
    <>
      <Field id="countryCode" label="Country" error={errors.countryCode?.message}>
        <Controller
          control={form.control}
          name="countryCode"
          render={({ field }) => (
            <CountryCombobox
              id="countryCode"
              ref={field.ref}
              value={field.value}
              onBlur={field.onBlur}
              invalid={Boolean(errors.countryCode)}
              describedBy={describedBy("countryCode", errors.countryCode?.message)}
              onChange={(cc) => {
                if (cc === field.value) return;
                field.onChange(cc);
                pickCity(null);
                form.setValue("postalCode", "", { shouldDirty: true });
              }}
            />
          )}
        />
      </Field>
      <Field id="cityId" label="City" error={cityError}>
        {typed ? (
          <Input id="cityId" autoComplete="address-level2" placeholder="Type your city" aria-invalid={Boolean(cityError)} aria-describedby={describedBy("cityId", cityError)} {...form.register("city")} />
        ) : (
          <Controller
            control={form.control}
            name="cityId"
            render={({ field }) => (
              <CityCombobox id="cityId" ref={field.ref} countryCode={country} value={city} onChange={pickCity} invalid={Boolean(cityError)} describedBy={describedBy("cityId", cityError)} />
            )}
          />
        )}
      </Field>
      <Field id="region" label={regionLabel(country)} error={errors.region?.message} hint={typed ? undefined : "Filled in from the city."}>
        {typed ? (
          <Input id="region" autoComplete="address-level1" {...form.register("region")} />
        ) : (
          <Input id="region" value={city?.region ?? ""} readOnly aria-readonly placeholder="—" aria-describedby="region-hint" className="bg-muted/40" />
        )}
      </Field>
      {usesPostalCode(country) ? (
        <Field id="postalCode" label={`${postalCodeLabel(country)} (optional)`} hint={postalHint} error={errors.postalCode?.message}>
          <Input
            id="postalCode"
            autoComplete="postal-code"
            inputMode={country === "US" ? "numeric" : "text"}
            aria-invalid={Boolean(errors.postalCode)}
            aria-describedby={describedBy("postalCode", errors.postalCode?.message, Boolean(postalHint))}
            {...form.register("postalCode")}
          />
        </Field>
      ) : null}
    </>
  );
}
