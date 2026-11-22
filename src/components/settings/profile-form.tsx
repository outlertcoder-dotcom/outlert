"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { COUNTRY_CODES } from "@/lib/validation/common";
import { profileSchema, type ProfileInput } from "@/lib/validation/account";
import { updateProfileAction } from "@/server/modules/account/actions";

const noop = () => () => {};

export function ProfileForm({ defaults, email }: { defaults: ProfileInput; email: string }) {
  const form = useForm<ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;
  const deviceZone = useSyncExternalStore(
    noop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "",
  );

  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    const list = COUNTRY_CODES.map((c) => ({ code: c as string, name: names.of(c) ?? c })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const us = list.find((c) => c.code === "US");
    return us ? [us, ...list.filter((c) => c.code !== "US")] : list;
  }, []);
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const country = useWatch({ control: form.control, name: "countryCode" });

  const onSubmit = form.handleSubmit(async (values) => {
    const r = await updateProfileAction(values);
    if (!r.ok) {
      for (const [k, msgs] of Object.entries(r.fieldErrors ?? {}))
        form.setError(k as keyof ProfileInput, { message: msgs[0] });
      return toast.error(r.message);
    }
    form.reset(values);
    toast.success("Profile saved");
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      <Field id="name" label="Name" error={errors.name?.message} className="sm:col-span-2">
        <Input
          id="name"
          autoComplete="name"
          aria-invalid={!!errors.name}
          aria-describedby={describedBy("name", errors.name?.message)}
          {...form.register("name")}
        />
      </Field>
      <Field
        id="email"
        label="Email"
        hint="Your sign-in email. Contact support to change it."
        className="sm:col-span-2"
      >
        <Input id="email" value={email} readOnly disabled aria-describedby="email-hint" />
      </Field>
      <Field id="countryCode" label="Country" error={errors.countryCode?.message}>
        <Select id="countryCode" aria-invalid={!!errors.countryCode} {...form.register("countryCode")}>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="postalCode"
        label={country === "US" ? "ZIP code" : "Postal code"}
        hint="Used to show deals near you."
        error={errors.postalCode?.message}
      >
        <Input
          id="postalCode"
          autoComplete="postal-code"
          inputMode={country === "US" ? "numeric" : "text"}
          aria-invalid={!!errors.postalCode}
          aria-describedby={describedBy("postalCode", errors.postalCode?.message, true)}
          {...form.register("postalCode")}
        />
      </Field>
      <Field
        id="timeZone"
        label="Time zone"
        hint="Deal end times and notifications use this."
        error={errors.timeZone?.message}
        className="sm:col-span-2"
      >
        <Select
          id="timeZone"
          aria-invalid={!!errors.timeZone}
          aria-describedby={describedBy("timeZone", errors.timeZone?.message, true)}
          {...form.register("timeZone")}
        >
          <option value="">
            Use my device&apos;s time zone{deviceZone ? ` (${deviceZone.replace(/_/g, " ")})` : ""}
          </option>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" disabled={!isDirty || isSubmitting} onClick={() => form.reset(defaults)}>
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
