"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { CityCombobox, type CityChoice } from "@/components/location/city-combobox";
import { CountryCombobox } from "@/components/location/country-combobox";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { postalCodeLabel, usesPostalCode } from "@/lib/geo";
import { soleZoneForCountry, timeZoneOptions, zoneOption } from "@/lib/timezones";
import { profileSchema, type ProfileInput } from "@/lib/validation/account";
import { updateProfileAction } from "@/server/modules/account/actions";

const noop = () => () => {};

/** Asia/Calcutta and Asia/Kolkata are the same zone. */
function sameZone(a: string, b: string): boolean {
  if (!a || !b) return false;
  try {
    const canon = (z: string) => new Intl.DateTimeFormat("en-US", { timeZone: z }).resolvedOptions().timeZone;
    return canon(a) === canon(b);
  } catch {
    return a === b;
  }
}

export function ProfileForm({ defaults, email, initialCity }: { defaults: ProfileInput; email: string; initialCity: CityChoice | null }) {
  const form = useForm<ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;
  const deviceZone = useSyncExternalStore(
    noop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "",
  );
  const [country, timeZone] = useWatch({ control: form.control, name: ["countryCode", "timeZone"] });
  const [city, setCity] = useState<CityChoice | null>(initialCity);
  // Once the member picks a time zone themselves, country and city changes stop suggesting one.
  const [zoneChosen, setZoneChosen] = useState(Boolean(defaults.timeZone));

  const zoneOptions = useMemo<ComboboxOption[]>(
    () => [
      { value: "", label: `Use my device's time zone${deviceZone ? ` ${zoneOption(deviceZone).label}` : ""}`, group: "Automatic", keywords: "device browser automatic" },
      ...timeZoneOptions(defaults.timeZone || null),
    ],
    [deviceZone, defaults.timeZone],
  );

  const suggestZone = (zone: string | null) => {
    if (zone && !zoneChosen) form.setValue("timeZone", zone, { shouldDirty: true });
  };

  const onSubmit = form.handleSubmit(async (values) => {
    const r = await updateProfileAction(values);
    if (!r.ok) {
      for (const [k, msgs] of Object.entries(r.fieldErrors ?? {})) form.setError(k as keyof ProfileInput, { message: msgs[0] });
      return toast.error(r.message);
    }
    form.reset(values);
    toast.success("Profile saved");
  });

  const zoneHint = timeZone && deviceZone && sameZone(timeZone, deviceZone) ? "Detected from your browser. Deal end times and notifications use this." : "Deal end times and notifications use this.";

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      <Field id="name" label="Name" error={errors.name?.message} className="sm:col-span-2">
        <Input id="name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={describedBy("name", errors.name?.message)} {...form.register("name")} />
      </Field>
      <Field id="email" label="Email" hint="Your sign-in email. Contact support to change it." className="sm:col-span-2">
        <Input id="email" value={email} readOnly disabled aria-describedby="email-hint" />
      </Field>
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
              onChange={(cc) => {
                if (cc === field.value) return;
                field.onChange(cc);
                setCity(null);
                form.setValue("cityId", null, { shouldDirty: true });
                if (!usesPostalCode(cc)) form.setValue("postalCode", "", { shouldDirty: true });
                suggestZone(soleZoneForCountry(cc));
              }}
            />
          )}
        />
      </Field>
      <Field id="cityId" label="City (optional)" hint="Used to show deals near you." error={errors.cityId?.message}>
        <Controller
          control={form.control}
          name="cityId"
          render={({ field }) => (
            <CityCombobox
              id="cityId"
              ref={field.ref}
              countryCode={country}
              value={city}
              clearable
              invalid={Boolean(errors.cityId)}
              describedBy={describedBy("cityId", errors.cityId?.message, true)}
              onChange={(c) => {
                setCity(c);
                field.onChange(c?.id ?? null);
                suggestZone(c?.timezone ?? null);
              }}
            />
          )}
        />
      </Field>
      {usesPostalCode(country) ? (
        <Field id="postalCode" label={`${postalCodeLabel(country)} (optional)`} hint={city ? undefined : "Or a postal code, if you prefer."} error={errors.postalCode?.message}>
          <Input
            id="postalCode"
            autoComplete="postal-code"
            inputMode={country === "US" ? "numeric" : "text"}
            aria-invalid={!!errors.postalCode}
            aria-describedby={describedBy("postalCode", errors.postalCode?.message, !city)}
            {...form.register("postalCode")}
          />
        </Field>
      ) : null}
      <Field id="timeZone" label="Time zone" hint={zoneHint} error={errors.timeZone?.message} className="sm:col-span-2">
        <Controller
          control={form.control}
          name="timeZone"
          render={({ field }) => (
            <Combobox
              id="timeZone"
              ref={field.ref}
              label="Time zone"
              options={zoneOptions}
              value={field.value}
              onBlur={field.onBlur}
              onChange={(z) => {
                setZoneChosen(true);
                field.onChange(z ?? "");
              }}
              searchPlaceholder="City, country or abbreviation"
              emptyMessage={(q) => `No time zones match “${q}”.`}
              invalid={Boolean(errors.timeZone)}
              describedBy={describedBy("timeZone", errors.timeZone?.message, true)}
            />
          )}
        />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          disabled={!isDirty || isSubmitting}
          onClick={() => {
            form.reset(defaults);
            setCity(initialCity);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          Save changes
        </Button>
      </div>
    </form>
  );
}
