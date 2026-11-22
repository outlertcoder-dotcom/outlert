"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, CheckCircle2, Loader2, User, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { normalizeHandle } from "@/lib/slug";
import { createChannelSchema, US_STATES, type CreateChannelInput } from "@/lib/validation/channel";
import { COUNTRY_CODES } from "@/lib/validation/common";
import { checkHandleAction, createChannelAction } from "@/server/modules/channels/actions";

type Cat = { id: string; name: string; children: { id: string; name: string }[] };
type HandleState = { status: "idle" | "checking" | "available" | "taken" | "invalid"; handle?: string };

function suggestHandle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
}

export function CreateChannelForm({ categories, defaultCountry }: { categories: Cat[]; defaultCountry: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [handleState, setHandleState] = useState<HandleState>({ status: "idle" });
  const [handleTouched, setHandleTouched] = useState(false);

  const form = useForm<CreateChannelInput>({
    resolver: zodResolver(createChannelSchema),
    defaultValues: {
      name: "",
      handle: "",
      kind: "INDIVIDUAL",
      categoryId: "",
      city: "",
      region: "",
      postalCode: "",
      countryCode: defaultCountry,
      acceptSellerTerms: false as unknown as true,
    },
  });
  const { errors, isSubmitting } = form.formState;
  const [name, handle, country] = useWatch({ control: form.control, name: ["name", "handle", "countryCode"] });

  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return COUNTRY_CODES.map((c) => ({ code: c as string, name: names.of(c) ?? c })).sort((a, b) =>
      a.code === "US" ? -1 : b.code === "US" ? 1 : a.name.localeCompare(b.name),
    );
  }, []);

  // Suggest a handle from the name until the user edits the handle themselves.
  useEffect(() => {
    if (!handleTouched && name) form.setValue("handle", suggestHandle(name), { shouldValidate: false });
  }, [name, handleTouched, form]);

  // Debounced, rate-limited availability check.
  useEffect(() => {
    const h = normalizeHandle(handle ?? "");
    if (!handle) return;
    if (!h) {
      const t = window.setTimeout(() => setHandleState({ status: "invalid" }), 0);
      return () => window.clearTimeout(t);
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setHandleState({ status: "checking", handle: h });
      const r = await checkHandleAction({ handle: h });
      if (cancelled) return;
      if (!r.ok) return setHandleState({ status: "idle" });
      setHandleState({
        status: r.data.available ? "available" : r.data.reason === "TAKEN" ? "taken" : "invalid",
        handle: h,
      });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [handle]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    if (handleState.status === "taken") return form.setError("handle", { message: "That handle is taken" });
    const r = await createChannelAction(values);
    if (!r.ok) {
      for (const [k, msgs] of Object.entries(r.fieldErrors ?? {}))
        form.setError(k as keyof CreateChannelInput, { message: msgs[0] });
      if (!r.fieldErrors) setFormError(r.message);
      return;
    }
    toast.success(`@${r.data.handle} is live`);
    router.push("/business/setup");
    router.refresh();
  });

  const handleHint =
    handleState.status === "checking" ? (
      <span className="inline-flex items-center gap-1">
        <Loader2 className="size-3.5 animate-spin" /> Checking…
      </span>
    ) : handleState.status === "available" ? (
      <span className="inline-flex items-center gap-1 text-success">
        <CheckCircle2 className="size-3.5" /> @{handleState.handle} is available
      </span>
    ) : handleState.status === "taken" ? (
      <span className="inline-flex items-center gap-1 text-destructive">
        <XCircle className="size-3.5" /> @{handleState.handle} is taken
      </span>
    ) : (
      "Your channel's web address. Lowercase letters, numbers and underscores."
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      {formError && <Callout tone="error">{formError}</Callout>}

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Who&apos;s selling?</legend>
        <Controller
          control={form.control}
          name="kind"
          render={({ field }) => (
            <div role="radiogroup" className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    v: "INDIVIDUAL",
                    icon: User,
                    t: "Individual seller",
                    d: "Creators, side hustles, resellers and freelancers.",
                  },
                  {
                    v: "BUSINESS",
                    icon: Building2,
                    t: "Business",
                    d: "Shops, restaurants, brands and service companies.",
                  },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={field.value === o.v}
                  onClick={() => field.onChange(o.v)}
                  className={cn(
                    "flex gap-3 rounded-lg border p-4 text-left transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                    field.value === o.v
                      ? "border-primary bg-primary-soft/50 ring-1 ring-primary"
                      : "bg-card hover:border-primary/40",
                  )}
                >
                  <o.icon className="mt-0.5 size-5 text-primary" aria-hidden />
                  <span>
                    <span className="block font-medium">{o.t}</span>
                    <span className="block text-sm text-muted-foreground">{o.d}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        />
        <p className="text-xs text-muted-foreground">
          Business registration isn&apos;t needed to start. You can apply for a verified badge later.
        </p>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="Channel name" error={errors.name?.message} className="sm:col-span-2">
          <Input
            id="name"
            placeholder="e.g. Austin Phone Repair"
            aria-invalid={!!errors.name}
            aria-describedby={describedBy("name", errors.name?.message)}
            {...form.register("name")}
          />
        </Field>
        <Field id="handle" label="Handle" error={errors.handle?.message} hint={handleHint} className="sm:col-span-2">
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
              @
            </span>
            <Input
              id="handle"
              className="pl-7"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={!!errors.handle || handleState.status === "taken"}
              aria-describedby={describedBy("handle", errors.handle?.message, true)}
              {...form.register("handle", { onChange: () => setHandleTouched(true) })}
            />
          </div>
        </Field>
        <Field id="categoryId" label="Main category" error={errors.categoryId?.message} className="sm:col-span-2">
          <Select id="categoryId" aria-invalid={!!errors.categoryId} {...form.register("categoryId")}>
            <option value="">Choose a category</option>
            {categories.map((c) => (
              <optgroup key={c.id} label={c.name}>
                <option value={c.id}>{c.name} (general)</option>
                {c.children.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field id="countryCode" label="Country" error={errors.countryCode?.message}>
          <Select id="countryCode" {...form.register("countryCode")}>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="city" label="City" error={errors.city?.message}>
          <Input id="city" autoComplete="address-level2" aria-invalid={!!errors.city} {...form.register("city")} />
        </Field>
        <Field
          id="region"
          label={country === "US" ? "State" : "State / province / region"}
          error={errors.region?.message}
        >
          {country === "US" ? (
            <Select id="region" {...form.register("region")}>
              <option value="">Choose a state</option>
              {US_STATES.map(([code, n]) => (
                <option key={code} value={code}>
                  {n}
                </option>
              ))}
            </Select>
          ) : (
            <Input id="region" autoComplete="address-level1" {...form.register("region")} />
          )}
        </Field>
        <Field
          id="postalCode"
          label={country === "US" ? "ZIP code (optional)" : "Postal code (optional)"}
          error={errors.postalCode?.message}
        >
          <Input
            id="postalCode"
            autoComplete="postal-code"
            inputMode={country === "US" ? "numeric" : "text"}
            aria-invalid={!!errors.postalCode}
            {...form.register("postalCode")}
          />
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        We show your city to buyers. Your street address stays private unless you add a public shop address later.
      </p>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2.5">
          <Controller
            control={form.control}
            name="acceptSellerTerms"
            render={({ field }) => (
              <Checkbox
                id="acceptSellerTerms"
                className="mt-0.5"
                checked={field.value === true}
                onCheckedChange={(v) => field.onChange(v === true)}
                aria-invalid={!!errors.acceptSellerTerms}
              />
            )}
          />
          <label htmlFor="acceptSellerTerms" className="text-sm leading-snug text-muted-foreground">
            I&apos;ll post accurate prices and honor my deals, as described in the{" "}
            <Link href="/terms" target="_blank" className="font-medium text-primary hover:underline">
              seller rules
            </Link>
            .
          </label>
        </div>
        {errors.acceptSellerTerms && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {errors.acceptSellerTerms.message}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="sm:justify-self-start" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Create my channel
      </Button>
    </form>
  );
}
