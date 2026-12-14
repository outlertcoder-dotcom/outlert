"use client";

import { DEAL_END_LABEL, DEAL_END_TIME, DEAL_END_ZONE } from "@/lib/deals/expiry";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Eye, Info, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { DealStatus } from "@/generated/prisma/enums";
import { DealCard } from "@/components/deals/deal-card";
import { CityCombobox, type CityChoice } from "@/components/location/city-combobox";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { DateTimePicker, END_PRESETS } from "@/components/ui/date-time-picker";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { STATUS_HELP, STATUS_LABEL } from "@/lib/deals/lifecycle";
import { categoryOptions } from "@/lib/categories";
import { countryName, regionLabel } from "@/lib/geo";
import { formatMoney } from "@/lib/money";
import {
  computeDiscount,
  CURRENCIES,
  DEAL_TYPE_OPTIONS,
  draftDealSchema,
  maxDealPriceFor,
  MIN_DISCOUNT_OFFERS,
  minDiscountMessage,
  OFFER_OPTIONS,
  publishDealSchemaFor,
  REDEMPTION_OPTIONS,
  type DealFormInput,
} from "@/lib/validation/deal";
import { saveDealAction } from "@/server/modules/deals/actions";
import type { DealCard as DealCardData } from "@/server/modules/deals/types";
import { DealImagesField } from "./deal-images-field";
import { DealStatusBadge } from "./status-badge";

type Cat = {
  id: string;
  name: string;
  icon: string | null;
  children: { id: string; name: string; icon: string | null }[];
};
export type EditorChannel = {
  name: string;
  handle: string;
  verified: boolean;
  avatarUrl: string | null;
  addressLabel: string | null;
  address: { city: string; region: string | null; countryCode: string } | null;
  countryCode: string;
  currency: string;
  /** Profile time zone; null = the browser's. */
  timeZone: string | null;
  hasContact: boolean;
  reviewFirst: boolean;
  suspiciousDiscount: number;
  /** Platform setting deals.minDiscountPercent (0 = off). */
  minDiscountPercent: number;
};

const noop = () => () => {};

let currencyNames: Intl.DisplayNames | null = null;
const CURRENCY_OPTIONS: ComboboxOption[] = CURRENCIES.map((c) => {
  currencyNames ??= new Intl.DisplayNames(["en"], { type: "currency" });
  return { value: c, label: c, description: currencyNames.of(c) ?? undefined };
});

const SECTIONS = [
  { id: "basics", label: "Basics" },
  { id: "offer", label: "Price & offer" },
  { id: "how", label: "How to get it" },
  { id: "photos", label: "Photos" },
  { id: "details", label: "Dates & terms" },
] as const;

export function DealEditor({
  dealId,
  status,
  rejectionReason,
  defaults,
  previews: initialPreviews,
  initialCity = null,
  categories,
  channel,
}: {
  dealId?: string;
  status: DealStatus | null;
  rejectionReason?: string | null;
  defaults: DealFormInput;
  previews: Record<string, string | null>;
  initialCity?: CityChoice | null;
  categories: Cat[];
  channel: EditorChannel;
}) {
  const router = useRouter();
  const intent = useRef<"draft" | "publish">("publish");
  const publishSchema = useMemo(() => publishDealSchemaFor(channel.minDiscountPercent), [channel.minDiscountPercent]);
  // Validate with the schema for the button that was pressed.
  const resolver: Resolver<DealFormInput> = (values, ctx, opts) =>
    zodResolver(intent.current === "publish" ? publishSchema : draftDealSchema)(values, ctx, opts as never) as never;
  // Deal dates are entered in the seller's time zone (profile, else this browser).
  const timeZone = useSyncExternalStore(
    noop,
    () => channel.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => channel.timeZone ?? "UTC",
  );
  const [dealCity, setDealCity] = useState<CityChoice | null>(initialCity);
  // "Today" for the end-date calendar, fixed when the editor opens.
  const [openedAt] = useState(() => Date.now());
  const form = useForm<DealFormInput>({
    resolver,
    defaultValues: defaults,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const [previews, setPreviews] = useState(initialPreviews);
  const [submitting, setSubmitting] = useState<null | "draft" | "publish">(null);
  const v = useWatch({ control: form.control }) as DealFormInput;

  const draftLike = status === null || status === "DRAFT" || status === "REJECTED";
  const primaryLabel = draftLike
    ? channel.reviewFirst
      ? "Submit for review"
      : "Publish deal"
    : status === "PENDING_REVIEW"
      ? "Update submission"
      : "Save changes";

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (form.formState.isDirty && !submitting) e.preventDefault();
    };
    addEventListener("beforeunload", onBefore);
    return () => removeEventListener("beforeunload", onBefore);
  }, [form.formState, submitting]);

  const original = Number(v.originalPrice?.replace(/[,$\s]/g, ""));
  const deal = Number(v.dealPrice?.replace(/[,$\s]/g, ""));
  const percentOffer = v.offerKind === "PERCENT_OFF";
  const pct = Number(v.percentOff?.trim().replace(/\s*%$/, ""));
  const discount = percentOffer
    ? v.percentOff?.trim() && Number.isInteger(pct) && pct >= 1 && pct <= 99
      ? pct
      : null
    : v.originalPrice && v.dealPrice && Number.isFinite(original) && Number.isFinite(deal)
      ? computeDiscount(original, deal)
      : null;
  // The platform minimum (deals.minDiscountPercent) for price drops and percent-off offers. Drafts may be below it.
  const min = channel.minDiscountPercent;
  const belowMin = min > 0 && MIN_DISCOUNT_OFFERS.includes(v.offerKind) && discount !== null && discount < min;
  const leafCats = useMemo(
    () =>
      categories.flatMap((c) => [
        { ...c, label: c.name, parent: null as string | null },
        ...c.children.map((ch) => ({ ...ch, label: ch.name, parent: c.name })),
      ]),
    [categories],
  );
  const categoryChoices = useMemo(() => categoryOptions(categories), [categories]);
  const cat = leafCats.find((c) => c.id === v.categoryId);

  const previewCard: DealCardData = {
    id: dealId ?? "preview",
    shortId: "preview",
    href: "#",
    title: v.title || "Your deal title",
    offerKind: v.offerKind,
    offerSummary: v.offerSummary || null,
    currency: v.currency,
    originalPrice: !percentOffer && v.originalPrice && Number.isFinite(original) ? String(original) : null,
    dealPrice: !percentOffer && v.dealPrice && Number.isFinite(deal) ? String(deal) : null,
    discountPercent: discount,
    redemptionMethod: v.redemptionMethod,
    dealType: v.dealType,
    isOnline: v.redemptionMethod === "EXTERNAL_LINK" || v.redemptionMethod === "AFFILIATE_LINK",
    expiresAt: v.expiresAt || null,
    publishedAt: new Date(0).toISOString(),
    rating: null,
    image:
      v.images?.[0] && previews[v.images[0].assetId]
        ? { url: previews[v.images[0].assetId]!, alt: v.images[0].alt || v.title }
        : null,
    category: { slug: "preview", name: cat?.label ?? "Category", icon: cat?.icon ?? null },
    channel: { handle: channel.handle, name: channel.name, verified: channel.verified, avatarUrl: channel.avatarUrl },
    location:
      v.location === "custom" && v.address?.city
        ? { city: v.address.city, region: v.address.region || null, countryCode: channel.countryCode }
        : v.location === "channel" && channel.address
          ? channel.address
          : null,
    coords: null,
  };

  async function submit(which: "draft" | "publish") {
    intent.current = which;
    setSubmitting(which);
    await form.handleSubmit(
      async () => {
        const r = await saveDealAction({ dealId, intent: which, data: form.getValues() });
        if (!r.ok) {
          for (const [k, msgs] of Object.entries(r.fieldErrors ?? {}))
            if (msgs?.[0]) form.setError(k as never, { message: msgs[0] });
          toast.error(r.message);
          focusFirstError(r.fieldErrors ?? {});
          return;
        }
        form.reset(form.getValues());
        const s = r.data.status;
        if (s === "PUBLISHED")
          toast.success(status === "PUBLISHED" ? "Changes saved" : "Your deal is live. Followers are being notified.");
        else if (s === "PENDING_REVIEW") toast.success("Sent for review. We'll notify you as soon as it's live.");
        else toast.success("Draft saved");
        if (!dealId) router.replace(`/business/deals/${r.data.dealId}/edit`);
        if (which === "publish")
          router.push(
            `/business/deals?tab=${s === "PUBLISHED" ? "live" : s === "PENDING_REVIEW" ? "review" : "drafts"}`,
          );
        else router.refresh();
      },
      (errs) => {
        toast.error("Check the highlighted fields.");
        focusFirstError(errs);
      },
    )();
    setSubmitting(null);
  }

  const err = (path: string) => {
    const parts = path.split(".");
    let cur: unknown = errors;
    for (const p of parts) cur = (cur as Record<string, unknown> | undefined)?.[p];
    return (cur as { message?: string } | undefined)?.message;
  };
  const reg = (name: Parameters<typeof form.register>[0]) => ({
    ...form.register(name),
    "aria-invalid": Boolean(err(name)) || undefined,
    "aria-describedby": describedBy(name, err(name)),
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit("publish");
      }}
      className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]"
    >
      <div className="flex min-w-0 flex-col gap-6">
        {status ? (
          <div
            className={cn(
              "flex items-start gap-3 rounded-xl border p-4",
              status === "REJECTED" ? "border-destructive/40 bg-destructive/5" : "bg-card",
            )}
          >
            <DealStatusBadge status={status} />
            <div className="text-sm">
              <p className="text-muted-foreground">{STATUS_HELP[status]}</p>
              {status === "REJECTED" && rejectionReason ? (
                <p className="mt-1">
                  <strong>Reviewer&apos;s note:</strong> {rejectionReason}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <nav
          aria-label="Editor sections"
          className="sticky top-16 z-10 -mx-1 hidden gap-1 overflow-x-auto bg-background/90 px-1 py-2 backdrop-blur md:flex"
        >
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {s.label}
            </a>
          ))}
        </nav>

        <Card id="basics" title="Basics">
          <Field
            id="title"
            label="Title"
            hint={`${v.title?.length ?? 0}/140 · Say what it is, e.g. “Full bike tune-up with free chain clean”. The price and discount are shown next to it automatically.`}
            error={err("title")}
          >
            <Input id="title" maxLength={140} placeholder="What's the deal?" {...reg("title")} />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Type of deal</legend>
            <Controller
              control={form.control}
              name="dealType"
              render={({ field }) => (
                <RadioCards
                  name="dealType"
                  value={field.value}
                  onChange={field.onChange}
                  options={Object.entries(DEAL_TYPE_OPTIONS).map(([value, o]) => ({ value, ...o }))}
                  columns="sm:grid-cols-3"
                />
              )}
            />
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="categoryId" label="Category" error={err("categoryId")}>
              <Controller
                control={form.control}
                name="categoryId"
                render={({ field }) => (
                  <Combobox
                    id="categoryId"
                    ref={field.ref}
                    label="Category"
                    options={categoryChoices}
                    value={field.value}
                    onChange={(id) => field.onChange(id ?? "")}
                    onBlur={field.onBlur}
                    placeholder="Choose a category"
                    searchPlaceholder="Type a category"
                    invalid={Boolean(err("categoryId"))}
                    describedBy={describedBy("categoryId", err("categoryId"))}
                  />
                )}
              />
            </Field>
            <Field
              id="itemName"
              label="Product or service name"
              hint="Optional. Brand and model help buyers search."
              error={err("itemName")}
            >
              <Input id="itemName" maxLength={140} placeholder="e.g. Trek FX 2 (2024)" {...reg("itemName")} />
            </Field>
          </div>
          <Field
            id="description"
            label="Description"
            hint={`${v.description?.length ?? 0}/5000 · What's included, condition, who it's for, anything buyers should know.`}
            error={err("description")}
          >
            <Textarea id="description" rows={7} maxLength={5000} {...reg("description")} />
          </Field>
        </Card>

        <Card id="offer" title="Price & offer">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Kind of offer</legend>
            <Controller
              control={form.control}
              name="offerKind"
              render={({ field }) => (
                <RadioCards
                  name="offerKind"
                  value={field.value}
                  onChange={field.onChange}
                  options={Object.entries(OFFER_OPTIONS).map(([value, o]) => ({ value, ...o }))}
                  columns="sm:grid-cols-5"
                  compact
                />
              )}
            />
          </fieldset>
          {percentOffer ? (
            <Field
              id="percentOff"
              label="Percent off"
              hint="A whole number, e.g. 20 for “20% off”."
              error={err("percentOff")}
              className="sm:max-w-56"
            >
              <div className="relative">
                <Input
                  id="percentOff"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="20"
                  className="pr-8"
                  {...reg("percentOff")}
                />
                <span
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
                  aria-hidden
                >
                  %
                </span>
              </div>
            </Field>
          ) : (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,9rem)_1fr_1fr]">
              <Field id="currency" label="Currency">
                <Controller
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <Combobox
                      id="currency"
                      ref={field.ref}
                      label="Currency"
                      options={CURRENCY_OPTIONS}
                      value={field.value}
                      onChange={(c) => c && field.onChange(c)}
                      onBlur={field.onBlur}
                      searchPlaceholder="Code or name"
                    />
                  )}
                />
              </Field>
              <Field
                id="originalPrice"
                label={v.offerKind === "PRICE_DROP" ? "Original price" : "Original price (optional)"}
                hint="Your usual price for the same thing."
                error={err("originalPrice")}
              >
                <Input id="originalPrice" inputMode="decimal" placeholder="0.00" {...reg("originalPrice")} />
              </Field>
              <Field
                id="dealPrice"
                label={v.offerKind === "PRICE_DROP" ? "Deal price" : "Deal price (optional)"}
                error={err("dealPrice")}
              >
                <Input id="dealPrice" inputMode="decimal" placeholder="0.00" {...reg("dealPrice")} />
              </Field>
            </div>
          )}
          {belowMin && discount !== null ? (
            <p
              id="min-discount"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong className="font-semibold">{minDiscountMessage(discount, min)}.</strong>{" "}
                {percentOffer
                  ? `Offer at least ${min}% off, or save it as a draft for now.`
                  : Number.isFinite(original) && original > 0
                    ? `Set the deal price to ${formatMoney(String(maxDealPriceFor(original, min)), v.currency)} or lower.`
                    : null}
              </span>
            </p>
          ) : discount !== null && !percentOffer ? (
            <p
              className={cn(
                "flex items-start gap-2 rounded-lg p-3 text-sm",
                discount >= channel.suspiciousDiscount ? "bg-warning/10" : "bg-muted/60",
              )}
              role="status"
            >
              {discount >= channel.suspiciousDiscount ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span>
                Buyers will see <strong className="tabular-nums">{Math.round(discount)}% off</strong> (
                {formatMoney(String(deal), v.currency)} instead of {formatMoney(String(original), v.currency)}). We
                calculate this for you.
                {discount >= channel.suspiciousDiscount
                  ? " Discounts this large are checked by our team before or after going live. Use a regular price you've actually charged."
                  : ""}
              </span>
            </p>
          ) : discount !== null && discount >= channel.suspiciousDiscount ? (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm" role="status">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> Discounts this large are
              checked by our team before or after going live.
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="offerSummary"
              label={
                v.offerKind === "PRICE_DROP" || v.offerKind === "FREEBIE" || v.offerKind === "PERCENT_OFF"
                  ? "Offer headline (optional)"
                  : "Offer headline"
              }
              hint={`${v.offerSummary?.length ?? 0}/80 · Shown on the card, e.g. “20% off all helmets”.`}
              error={err("offerSummary")}
            >
              <Input id="offerSummary" maxLength={80} {...reg("offerSummary")} />
            </Field>
            <Field
              id="couponCode"
              label="Coupon code (optional)"
              hint="Buyers can copy it with one tap."
              error={err("couponCode")}
            >
              <Input
                id="couponCode"
                maxLength={64}
                className="font-mono uppercase"
                autoCapitalize="characters"
                spellCheck={false}
                {...reg("couponCode")}
              />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            Prices are shown as provided by you. Outlert doesn&apos;t verify them, so keep them accurate: misleading
            prices are removed.
          </p>
        </Card>

        <Card id="how" title="How buyers get it">
          <Controller
            control={form.control}
            name="redemptionMethod"
            render={({ field }) => (
              <RadioCards
                name="redemptionMethod"
                value={field.value}
                onChange={field.onChange}
                options={Object.entries(REDEMPTION_OPTIONS).map(([value, o]) => ({ value, ...o }))}
                columns="sm:grid-cols-2 lg:grid-cols-4"
              />
            )}
          />
          {v.redemptionMethod === "EXTERNAL_LINK" ? (
            <Field
              id="externalUrl"
              label="Link to the deal"
              hint="The exact page where buyers can get this offer."
              error={err("externalUrl")}
            >
              <Input
                id="externalUrl"
                inputMode="url"
                placeholder="https://yourshop.com/product"
                {...reg("externalUrl")}
              />
            </Field>
          ) : null}
          {v.redemptionMethod === "AFFILIATE_LINK" ? (
            <Field
              id="affiliateUrl"
              label="Affiliate link"
              hint="We label the deal as an affiliate link and add rel=sponsored, as the FTC requires."
              error={err("affiliateUrl")}
            >
              <Input
                id="affiliateUrl"
                inputMode="url"
                placeholder="https://store.example.com/item?tag=yourtag"
                {...reg("affiliateUrl")}
              />
            </Field>
          ) : null}
          {v.redemptionMethod === "CONTACT_SELLER" ? (
            <Field
              id="contactPhone"
              label="Phone for this deal (optional)"
              hint={
                channel.hasContact
                  ? "Leave empty to use your channel's contact details."
                  : "Add a number, or add contact details in Channel settings."
              }
              error={err("contactPhone")}
            >
              <Input id="contactPhone" type="tel" placeholder="+1 512 555 0100" {...reg("contactPhone")} />
            </Field>
          ) : null}
          {v.redemptionMethod === "IN_STORE" || v.redemptionMethod === "CONTACT_SELLER" ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-medium">Location</legend>
              <div
                className="flex flex-col gap-2 text-sm"
                role="radiogroup"
                aria-describedby={err("location") ? "location-error" : undefined}
              >
                {channel.addressLabel ? (
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      value="channel"
                      {...form.register("location")}
                      className="size-4 accent-[var(--primary)]"
                    />{" "}
                    Use my channel&apos;s location ({channel.addressLabel})
                  </label>
                ) : null}
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    value="custom"
                    {...form.register("location")}
                    className="size-4 accent-[var(--primary)]"
                  />{" "}
                  A different address for this deal
                </label>
                {v.redemptionMethod === "CONTACT_SELLER" ? (
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      value="none"
                      {...form.register("location")}
                      className="size-4 accent-[var(--primary)]"
                    />{" "}
                    No location (I deliver or ship)
                  </label>
                ) : null}
              </div>
              {err("location") ? (
                <p id="location-error" className="text-sm text-destructive">
                  {err("location")}
                </p>
              ) : null}
              {v.location === "custom" ? (
                <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
                  <p className="text-sm sm:col-span-2">
                    <span className="text-muted-foreground">Country:</span>{" "}
                    <strong className="font-medium">{countryName(channel.countryCode)}</strong>
                    <span className="block text-xs text-muted-foreground">
                      Deals are listed in your channel&apos;s country.
                    </span>
                  </p>
                  {err("address.countryCode") ? (
                    <p className="text-sm font-medium text-destructive sm:col-span-2" role="alert">
                      {err("address.countryCode")}
                    </p>
                  ) : null}
                  <Field id="address.cityId" label="City" error={err("address.cityId") ?? err("address.city")}>
                    <Controller
                      control={form.control}
                      name="address.cityId"
                      render={({ field }) => (
                        <CityCombobox
                          id="address.cityId"
                          ref={field.ref}
                          countryCode={channel.countryCode}
                          value={dealCity}
                          invalid={Boolean(err("address.cityId"))}
                          describedBy={describedBy("address.cityId", err("address.cityId"))}
                          onChange={(c) => {
                            setDealCity(c);
                            field.onChange(c?.id ?? null);
                            form.setValue("address.city", c?.name ?? "", { shouldDirty: true });
                            form.setValue(
                              "address.region",
                              c ? ((channel.countryCode === "US" ? c.regionCode : c.region) ?? "") : "",
                              { shouldDirty: true },
                            );
                            form.setValue("address.countryCode", channel.countryCode);
                          }}
                        />
                      )}
                    />
                  </Field>
                  <Field id="address.region" label={regionLabel(channel.countryCode)} hint="Filled in from the city.">
                    <Input
                      id="address.region"
                      readOnly
                      aria-readonly
                      value={dealCity?.region ?? v.address?.region ?? ""}
                      placeholder="—"
                      aria-describedby="address.region-hint"
                      className="bg-muted/40"
                    />
                  </Field>
                  <Field
                    id="address.line1"
                    label="Street address (optional)"
                    error={err("address.line1")}
                    className="sm:col-span-2"
                  >
                    <Input id="address.line1" autoComplete="address-line1" {...reg("address.line1")} />
                  </Field>
                  {channel.countryCode === "US" ? (
                    <Field id="address.postalCode" label="ZIP code (optional)" error={err("address.postalCode")}>
                      <Input
                        id="address.postalCode"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        {...reg("address.postalCode")}
                      />
                    </Field>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          ) : null}
        </Card>

        <Card id="photos" title="Photos" description="Deals with a real photo get far more clicks.">
          <Controller
            control={form.control}
            name="images"
            render={({ field }) => (
              <DealImagesField
                value={field.value ?? []}
                onChange={(x) => field.onChange(x)}
                previews={previews}
                onPreview={(id, url) => setPreviews((p) => ({ ...p, [id]: url }))}
                error={err("images")}
              />
            )}
          />
        </Card>

        <Card id="details" title="Dates, stock & terms">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Controller
              control={form.control}
              name="startsAt"
              render={({ field }) => (
                <Field id="startsAt" label="Starts (optional)" hint="Leave empty to start now." error={err("startsAt")}>
                  <DateTimePicker
                    id="startsAt"
                    ref={field.ref}
                    label="Starts"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    timeZone={timeZone}
                    defaultTime={{ hour: 9, minute: 0 }}
                    notAfter={v.expiresAt ? new Date(v.expiresAt) : null}
                    placeholder="Starts now"
                    invalid={Boolean(err("startsAt"))}
                    describedBy={describedBy("startsAt", err("startsAt"), true)}
                  />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="expiresAt"
              render={({ field }) => (
                <Field
                  id="expiresAt"
                  label="Ends"
                  hint={`The deal ends at ${DEAL_END_LABEL} on this date and is then hidden automatically.`}
                  error={err("expiresAt")}
                >
                  <DateTimePicker
                    id="expiresAt"
                    ref={field.ref}
                    label="Ends"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    timeZone={DEAL_END_ZONE}
                    fixedTime={DEAL_END_TIME}
                    note={{ footer: `Deals end at ${DEAL_END_LABEL} on the chosen date.`, suffix: "ET" }}
                    clearable={false}
                    notBefore={new Date(Math.max(openedAt, v.startsAt ? new Date(v.startsAt).getTime() || 0 : 0))}
                    notAfter={new Date(openedAt + 365 * 86_400_000)}
                    presets={END_PRESETS}
                    placeholder="Choose the end date"
                    invalid={Boolean(err("expiresAt"))}
                    describedBy={describedBy("expiresAt", err("expiresAt"), true)}
                  />
                </Field>
              )}
            />
            <Field id="availability" label="Stock" error={err("availability")}>
              <Select id="availability" {...reg("availability")}>
                <option value="AVAILABLE">Available</option>
                <option value="LIMITED">Limited stock</option>
                <option value="SOLD_OUT">Sold out</option>
              </Select>
            </Field>
          </div>
          <Field
            id="terms"
            label="Terms (optional)"
            hint="Conditions, exclusions, limits per customer."
            error={err("terms")}
          >
            <Textarea id="terms" rows={3} maxLength={3000} {...reg("terms")} />
          </Field>
        </Card>

        <div
          id="publish"
          className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border"
        >
          <p className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            {belowMin ? (
              <span className="font-medium text-destructive">Deals need at least {min}% off to be published.</span>
            ) : draftLike && channel.reviewFirst ? (
              <>
                <ShieldCheck className="size-4 text-primary" aria-hidden /> New channels&apos; first deals are reviewed
                before going live, usually within a few hours.
              </>
            ) : isDirty ? (
              "Unsaved changes"
            ) : status ? (
              STATUS_LABEL[status]
            ) : null}
          </p>
          <Button asChild variant="ghost">
            <Link href="/business/deals">Cancel</Link>
          </Button>
          {draftLike ? (
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => void submit("draft")}>
              {submitting === "draft" ? <Loader2 className="animate-spin" aria-hidden /> : null} Save draft
            </Button>
          ) : null}
          <Button
            type="submit"
            disabled={isSubmitting || belowMin}
            aria-describedby={belowMin ? "min-discount" : undefined}
          >
            {submitting === "publish" ? <Loader2 className="animate-spin" aria-hidden /> : null} {primaryLabel}
          </Button>
        </div>
      </div>

      <aside className="hidden xl:block" aria-label="Card preview">
        <div className="sticky top-24 flex flex-col gap-3">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Eye className="size-4" aria-hidden /> How buyers see it
          </p>
          <div inert aria-hidden="true" className="pointer-events-none">
            <DealCard deal={previewCard} now={0} />
          </div>
          <p className="text-xs text-muted-foreground">
            Cards show the cover photo, price, your channel and the end date.
          </p>
        </div>
      </aside>
    </form>
  );
}

function focusFirstError(errs: FieldErrors | Record<string, unknown>) {
  const first = Object.keys(errs)[0];
  if (!first) return;
  const sub = (errs as Record<string, Record<string, unknown>>)[first];
  const id =
    first === "address" && sub && typeof sub === "object"
      ? `address.${Object.keys(sub).find((k) => k !== "message" && k !== "type" && k !== "ref") ?? "city"}`
      : first;
  const el =
    document.getElementById(id) ??
    document.getElementById(first === "images" ? "photos" : first === "location" ? "how" : first);
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (el instanceof HTMLElement && "focus" in el) setTimeout(() => el.focus({ preventScroll: true }), 300);
}

function Card({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32 rounded-xl border bg-card">
      <header className="border-b px-5 py-4 sm:px-6">
        <h2 id={`${id}-title`} className="font-semibold">
          {title}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </header>
      <div className="flex flex-col gap-5 p-5 sm:p-6">{children}</div>
    </section>
  );
}

function RadioCards({
  name,
  value,
  onChange,
  options,
  columns,
  compact,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; hint: string }[];
  columns: string;
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" className={cn("grid gap-2", columns)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            value === o.value ? "border-primary bg-primary-soft/60" : "hover:bg-muted/60",
            compact && "p-2.5",
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          <span className="text-sm font-medium">{o.label}</span>
          <span className="text-xs text-muted-foreground">{o.hint}</span>
        </label>
      ))}
    </div>
  );
}
