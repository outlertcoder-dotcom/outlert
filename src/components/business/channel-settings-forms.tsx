"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AtSign, Loader2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import type { z } from "zod";
import { toast } from "sonner";
import { LocationPinMap } from "@/components/business/location-pin-map";
import { ChannelDescription } from "@/components/channels/channel-description";
import { type CityChoice } from "@/components/location/city-combobox";
import { PlaceFields, type PlaceFormValues } from "@/components/location/place-fields";
import { ImageUploader } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  channelContactSchema,
  channelLocationSchema,
  channelProfileSchema,
  SOCIAL_PLATFORMS,
  type ChannelContactInput,
  type ChannelLocationInput,
  type ChannelProfileInput,
  type SocialPlatform,
} from "@/lib/validation/channel";
import { categoryOptions } from "@/lib/categories";
import type { LatLng } from "@/lib/geo";
import { changeHandleAction, setChannelImageAction, updateChannelContactAction, updateChannelLocationAction, updateChannelProfileAction } from "@/server/modules/channels/actions";

type Cat = { id: string; name: string; children: { id: string; name: string }[] };
type FieldErrors = Record<string, string[] | undefined> | undefined;

function applyFieldErrors(fieldErrors: FieldErrors, setError: (k: never, v: { message: string }) => void) {
  for (const [k, msgs] of Object.entries(fieldErrors ?? {})) if (msgs?.[0]) setError(k as never, { message: msgs[0] });
}

function SaveBar({ dirty, submitting, label = "Save changes" }: { dirty: boolean; submitting: boolean; label?: string }) {
  return (
    <div className="flex items-center justify-end gap-3 sm:col-span-2">
      {dirty ? <span className="text-xs text-muted-foreground">Unsaved changes</span> : null}
      <Button type="submit" disabled={!dirty || submitting}>
        {submitting ? <Loader2 className="animate-spin" aria-hidden /> : null} {label}
      </Button>
    </div>
  );
}

/* ---------------- Images ---------------- */

export function ChannelImagesForm({ name, avatarUrl, coverUrl }: { name: string; avatarUrl: string | null; coverUrl: string | null }) {
  const save = (which: "avatar" | "cover") => async (assetId: string) => {
    const r = await setChannelImageAction({ which, assetId });
    return r.ok ? { ok: true, url: r.data.url } : { ok: false, message: r.message };
  };
  const remove = (which: "avatar" | "cover") => async () => {
    const r = await setChannelImageAction({ which, assetId: null });
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  };
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="mb-2 text-sm font-medium">Cover image</h3>
        <ImageUploader purpose="CHANNEL_COVER" label="Cover" currentUrl={coverUrl} onSave={save("cover")} onRemove={remove("cover")} />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-medium">Profile picture</h3>
        <ImageUploader purpose="CHANNEL_AVATAR" label="Profile picture" currentUrl={avatarUrl} onSave={save("avatar")} onRemove={remove("avatar")} fallback={<span className="text-2xl font-semibold text-muted-foreground">{initials}</span>} />
      </div>
    </div>
  );
}

/* ---------------- Profile ---------------- */

export function ChannelProfileForm({ defaults, categories }: { defaults: ChannelProfileInput; categories: Cat[] }) {
  const form = useForm<ChannelProfileInput>({ resolver: zodResolver(channelProfileSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;
  const description = useWatch({ control: form.control, name: "description" }) ?? "";
  const onSubmit = form.handleSubmit(async (values) => {
    const r = await updateChannelProfileAction(values);
    if (!r.ok) {
      applyFieldErrors(r.fieldErrors, form.setError as never);
      return toast.error(r.message);
    }
    form.reset(values);
    toast.success("Channel profile saved");
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      <Field id="name" label="Channel name" error={errors.name?.message} className="sm:col-span-2">
        <Input id="name" aria-invalid={!!errors.name} aria-describedby={describedBy("name", errors.name?.message)} {...form.register("name")} />
      </Field>
      <Field id="kind" label="Seller type" hint="Businesses can apply for verification later.">
        <Select id="kind" aria-describedby="kind-hint" {...form.register("kind")}>
          <option value="INDIVIDUAL">Individual seller</option>
          <option value="BUSINESS">Business</option>
        </Select>
      </Field>
      <Field id="categoryId" label="Main category" error={errors.categoryId?.message}>
        <Controller
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <Combobox
              id="categoryId"
              ref={field.ref}
              label="Main category"
              options={categoryOptions(categories)}
              value={field.value}
              onChange={(id) => id && field.onChange(id)}
              onBlur={field.onBlur}
              searchPlaceholder="Type a category"
              invalid={!!errors.categoryId}
              describedBy={describedBy("categoryId", errors.categoryId?.message)}
            />
          )}
        />
      </Field>
      <Field id="description" label="About your channel" hint={`${description.length}/1000 characters · What you sell, what makes you different, opening hours. Line breaks and links are kept.`} error={errors.description?.message} className="sm:col-span-2">
        <Textarea id="description" rows={5} maxLength={1000} aria-invalid={!!errors.description} aria-describedby={describedBy("description", errors.description?.message, true)} {...form.register("description")} />
      </Field>
      <div className="overflow-hidden rounded-lg border bg-card sm:col-span-2">
        <p className="border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">Preview: the first two lines show at the top of your channel</p>
        <div className="px-4 py-3">
          <ChannelDescription text={description.trim() || "Describe what you sell, what makes you different and when you're open."} name={defaults.name} />
        </div>
      </div>
      <SaveBar dirty={isDirty} submitting={isSubmitting} />
    </form>
  );
}

/* ---------------- Contact ---------------- */

export function ChannelContactForm({ defaults }: { defaults: ChannelContactInput }) {
  // The schema normalizes (phones → E.164, URLs → https). Validate client-side, but send the raw
  // input: the server parses it again with the same schema.
  const form = useForm<ChannelContactInput, unknown, z.output<typeof channelContactSchema>>({ resolver: zodResolver(channelContactSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async () => {
    const values = form.getValues();
    const r = await updateChannelContactAction(values);
    if (!r.ok) {
      applyFieldErrors(r.fieldErrors, form.setError as never);
      return toast.error(r.message);
    }
    form.reset(values);
    toast.success("Contact details saved");
  });
  const socialErr = (p: SocialPlatform) => errors.social?.[p]?.message;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      <p className="text-sm text-muted-foreground sm:col-span-2">All optional. Phone numbers and email are only shown when a visitor taps &ldquo;Show contact details&rdquo;.</p>
      <Field id="phone" label="Phone" error={errors.phone?.message}>
        <Input id="phone" type="tel" autoComplete="tel" placeholder="+1 512 555 0100" aria-invalid={!!errors.phone} {...form.register("phone")} />
      </Field>
      <Field id="whatsapp" label="WhatsApp" error={errors.whatsapp?.message}>
        <Input id="whatsapp" type="tel" placeholder="+1 512 555 0100" aria-invalid={!!errors.whatsapp} {...form.register("whatsapp")} />
      </Field>
      <Field id="publicEmail" label="Public email" error={errors.publicEmail?.message}>
        <Input id="publicEmail" type="email" placeholder="hello@yourshop.com" aria-invalid={!!errors.publicEmail} {...form.register("publicEmail")} />
      </Field>
      <Field id="websiteUrl" label="Website" error={errors.websiteUrl?.message}>
        <Input id="websiteUrl" inputMode="url" placeholder="yourshop.com" aria-invalid={!!errors.websiteUrl} {...form.register("websiteUrl")} />
      </Field>
      <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Social profiles</legend>
        {(Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]).map((p) => (
          <Field key={p} id={`social-${p}`} label={SOCIAL_PLATFORMS[p].label} error={socialErr(p)}>
            <Input id={`social-${p}`} inputMode="url" placeholder={`${SOCIAL_PLATFORMS[p].hosts[0]}/yourname`} aria-invalid={!!socialErr(p)} {...form.register(`social.${p}`)} />
          </Field>
        ))}
      </fieldset>
      <SaveBar dirty={isDirty} submitting={isSubmitting} />
    </form>
  );
}

/* ---------------- Location ---------------- */

export function ChannelLocationForm({ defaults, kind, initialCity }: { defaults: ChannelLocationInput; kind: "INDIVIDUAL" | "BUSINESS"; initialCity: CityChoice | null }) {
  const form = useForm<ChannelLocationInput>({ resolver: zodResolver(channelLocationSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;
  const show = useWatch({ control: form.control, name: "showAddress" });
  const [lat, lng] = useWatch({ control: form.control, name: ["latitude", "longitude"] });
  const [city, setCity] = useState<CityChoice | null>(initialCity);
  const pin = lat != null && lng != null ? { lat, lng } : null;
  const setPin = (p: LatLng | null) => {
    form.setValue("latitude", p?.lat ?? null, { shouldDirty: true });
    form.setValue("longitude", p?.lng ?? null, { shouldDirty: true });
  };
  const onSubmit = form.handleSubmit(async (values) => {
    const r = await updateChannelLocationAction(values);
    if (!r.ok) {
      applyFieldErrors(r.fieldErrors, form.setError as never);
      return toast.error(r.message);
    }
    form.reset(values);
    toast.success(r.data.pinned ? "Location saved with your map pin" : r.data.geocoded ? "Location saved" : "Location saved. Choose your city from the list so nearby buyers find you.");
  });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      <PlaceFields
        form={form as unknown as UseFormReturn<PlaceFormValues>}
        initialCity={initialCity}
        onCityChange={(c) => {
          setCity(c);
          setPin(null); // a new city starts at its centre
        }}
      />
      <Field id="line1" label="Street address" hint={kind === "INDIVIDUAL" ? "Optional. Only needed if buyers visit you." : "Your shop's address."} error={errors.line1?.message} className="sm:col-span-2">
        <Input id="line1" autoComplete="address-line1" aria-invalid={!!errors.line1} {...form.register("line1")} />
      </Field>
      <LocationPinMap city={city} pin={pin} onPinChange={setPin} error={errors.latitude?.message} />
      <div className="flex items-start justify-between gap-4 rounded-lg border p-4 sm:col-span-2">
        <div>
          <label htmlFor="showAddress" className="text-sm font-medium">
            Show street address publicly
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {show ? "Buyers see your full address and can get directions." : "Buyers only see your city. Distances are approximate (about 1 km)."} Turn this on for a shop, keep it off if you sell from home.
          </p>
        </div>
        <Switch id="showAddress" checked={Boolean(show)} onCheckedChange={(v) => form.setValue("showAddress", v, { shouldDirty: true, shouldValidate: true })} />
      </div>
      <SaveBar dirty={isDirty} submitting={isSubmitting} />
    </form>
  );
}

/* ---------------- Handle ---------------- */

export function ChannelHandleForm({ handle, nextChangeAt, locked }: { handle: string; nextChangeAt: string | null; locked: boolean }) {
  const [value, setValue] = useState(handle);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (value.trim().toLowerCase() === handle) return;
        setPending(true);
        const r = await changeHandleAction({ handle: value });
        setPending(false);
        if (!r.ok) {
          setError(r.fieldErrors?.handle?.[0] ?? r.message);
          return;
        }
        setError(null);
        toast.success(`Your channel is now @${r.data.handle}`);
      }}
    >
      <Field
        id="handle"
        label="Handle"
        error={error ?? undefined}
        hint={locked ? `You can change it again on ${new Date(nextChangeAt!).toLocaleDateString(undefined, { month: "long", day: "numeric" })}.` : "Your channel URL. Old links keep working. You can change it once every 30 days."}
      >
        <div className="relative">
          <AtSign className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="handle" value={value} disabled={locked} onChange={(e) => setValue(e.target.value.toLowerCase())} maxLength={30} className="pl-9" aria-invalid={!!error} aria-describedby={describedBy("handle", error ?? undefined, true)} autoComplete="off" spellCheck={false} />
        </div>
      </Field>
      <p className="text-xs text-muted-foreground">
        outlert.com/channels/<strong className="text-foreground">{value || "…"}</strong>
      </p>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={locked || pending || value.trim().toLowerCase() === handle}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null} Change handle
        </Button>
      </div>
    </form>
  );
}
