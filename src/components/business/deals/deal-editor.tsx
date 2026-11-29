"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Eye, Info, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { DealStatus } from "@/generated/prisma/enums";
import { DealCard } from "@/components/deals/deal-card";
import { Button } from "@/components/ui/button";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { STATUS_HELP, STATUS_LABEL } from "@/lib/deals/lifecycle";
import { formatMoney } from "@/lib/money";
import { US_STATES } from "@/lib/validation/channel";
import {
  computeDiscount,
  CURRENCIES,
  DEAL_TYPE_OPTIONS,
  draftDealSchema,
  OFFER_OPTIONS,
  publishDealSchema,
  REDEMPTION_OPTIONS,
  type DealFormInput,
} from "@/lib/validation/deal";
import { saveDealAction } from "@/server/modules/deals/actions";
import type { DealCard as DealCardData } from "@/server/modules/deals/types";
import { DealImagesField } from "./deal-images-field";
import { DealStatusBadge } from "./status-badge";

type Cat = { id: string; name: string; icon: string | null; children: { id: string; name: string; icon: string | null }[] };
export type EditorChannel = {
  name: string;
  handle: string;
  verified: boolean;
  avatarUrl: string | null;
  addressLabel: string | null;
  address: { city: string; region: string | null; countryCode: string } | null;
  countryCode: string;
  hasContact: boolean;
  reviewFirst: boolean;
  suspiciousDiscount: number;
};

const SECTIONS = [
  { id: "basics", label: "Basics" },
  { id: "offer", label: "Price & offer" },
  { id: "how", label: "How to get it" },
  { id: "photos", label: "Photos" },
  { id: "details", label: "Dates & terms" },
] as const;

function toLocalInput(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DealEditor({
  dealId,
  status,
  rejectionReason,
  defaults,
  previews: initialPreviews,
  categories,
  channel,
}: {
  dealId?: string;
  status: DealStatus | null;
  rejectionReason?: string | null;
  defaults: DealFormInput;
  previews: Record<string, string | null>;
  categories: Cat[];
  channel: EditorChannel;
}) {
  const router = useRouter();
  const intent = useRef<"draft" | "publish">("publish");
  // Validate with the schema for the button that was pressed.
  const resolver: Resolver<DealFormInput> = (values, ctx, opts) => zodResolver(intent.current === "publish" ? publishDealSchema : draftDealSchema)(values, ctx, opts as never) as never;
  const form = useForm<DealFormInput>({ resolver, defaultValues: defaults, mode: "onSubmit", reValidateMode: "onChange" });
  const { errors, isSubmitting, isDirty } = form.formState;
  const [previews, setPreviews] = useState(initialPreviews);
  const [submitting, setSubmitting] = useState<null | "draft" | "publish">(null);
  const v = useWatch({ control: form.control }) as DealFormInput;

  const draftLike = status === null || status === "DRAFT" || status === "REJECTED";
  const primaryLabel = draftLike ? (channel.reviewFirst ? "Submit for review" : "Publish deal") : status === "PENDING_REVIEW" ? "Update submission" : "Save changes";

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
  const discount = v.originalPrice && v.dealPrice && Number.isFinite(original) && Number.isFinite(deal) ? computeDiscount(original, deal) : null;
  const leafCats = useMemo(() => categories.flatMap((c) => [{ ...c, label: c.name, parent: null as string | null }, ...c.children.map((ch) => ({ ...ch, label: ch.name, parent: c.name }))]), [categories]);
  const cat = leafCats.find((c) => c.id === v.categoryId);

  const previewCard: DealCardData = {
    id: dealId ?? "preview",
    shortId: "preview",
    href: "#",
    title: v.title || "Your deal title",
    offerKind: v.offerKind,
    offerSummary: v.offerSummary || null,
    currency: v.currency,
    originalPrice: v.originalPrice && Number.isFinite(original) ? String(original) : null,
    dealPrice: v.dealPrice && Number.isFinite(deal) ? String(deal) : null,
    discountPercent: discount,
    redemptionMethod: v.redemptionMethod,
    dealType: v.dealType,
    isOnline: v.redemptionMethod === "EXTERNAL_LINK" || v.redemptionMethod === "AFFILIATE_LINK",
    expiresAt: v.expiresAt || null,
    publishedAt: new Date(0).toISOString(),
    image: v.images?.[0] && previews[v.images[0].assetId] ? { url: previews[v.images[0].assetId]!, alt: v.images[0].alt || v.title } : null,
    category: { slug: "preview", name: cat?.label ?? "Category", icon: cat?.icon ?? null },
    channel: { handle: channel.handle, name: channel.name, verified: channel.verified, avatarUrl: channel.avatarUrl },
    location: v.location === "custom" && v.address?.city ? { city: v.address.city, region: v.address.region || null, countryCode: channel.countryCode } : v.location === "channel" && channel.address ? channel.address : null,
    coords: null,
  };

  async function submit(which: "draft" | "publish") {
    intent.current = which;
    setSubmitting(which);
    await form.handleSubmit(
      async () => {
        const r = await saveDealAction({ dealId, intent: which, data: form.getValues() });
        if (!r.ok) {
          for (const [k, msgs] of Object.entries(r.fieldErrors ?? {})) if (msgs?.[0]) form.setError(k as never, { message: msgs[0] });
          toast.error(r.message);
          focusFirstError(r.fieldErrors ?? {});
          return;
        }
        form.reset(form.getValues());
        const s = r.data.status;
        if (s === "PUBLISHED") toast.success(status === "PUBLISHED" ? "Changes saved" : "Your deal is live. Followers are being notified.");
        else if (s === "PENDING_REVIEW") toast.success("Sent for review. We'll notify you as soon as it's live.");
        else toast.success("Draft saved");
        if (!dealId) router.replace(`/business/deals/${r.data.dealId}/edit`);
        if (which === "publish") router.push(`/business/deals?tab=${s === "PUBLISHED" ? "live" : s === "PENDING_REVIEW" ? "review" : "drafts"}`);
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
  const reg = (name: Parameters<typeof form.register>[0]) => ({ ...form.register(name), "aria-invalid": Boolean(err(name)) || undefined, "aria-describedby": describedBy(name, err(name)) });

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
          <div className={cn("flex items-start gap-3 rounded-xl border p-4", status === "REJECTED" ? "border-destructive/40 bg-destructive/5" : "bg-card")}>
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

        <nav aria-label="Editor sections" className="sticky top-16 z-10 -mx-1 hidden gap-1 overflow-x-auto bg-background/90 px-1 py-2 backdrop-blur md:flex">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
              {s.label}
            </a>
          ))}
        </nav>

        <Card id="basics" title="Basics">
          <Field id="title" label="Title" hint={`${v.title?.length ?? 0}/140 · Say what it is and the deal, e.g. “Full bike tune-up for $59”.`} error={err("title")}>
            <Input id="title" maxLength={140} placeholder="What's the deal?" {...reg("title")} />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Type of deal</legend>
            <Controller
              control={form.control}
              name="dealType"
              render={({ field }) => (
                <RadioCards name="dealType" value={field.value} onChange={field.onChange} options={Object.entries(DEAL_TYPE_OPTIONS).map(([value, o]) => ({ value, ...o }))} columns="sm:grid-cols-3" />
              )}
            />
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="categoryId" label="Category" error={err("categoryId")}>
              <Select id="categoryId" {...reg("categoryId")}>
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
            <Field id="itemName" label="Product or service name" hint="Optional. Brand and model help buyers search." error={err("itemName")}>
              <Input id="itemName" maxLength={140} placeholder="e.g. Trek FX 2 (2024)" {...reg("itemName")} />
            </Field>
          </div>
          <Field id="description" label="Description" hint={`${v.description?.length ?? 0}/5000 · What's included, condition, who it's for, anything buyers should know.`} error={err("description")}>
            <Textarea id="description" rows={7} maxLength={5000} {...reg("description")} />
          </Field>
        </Card>

        <Card id="offer" title="Price & offer">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Kind of offer</legend>
            <Controller control={form.control} name="offerKind" render={({ field }) => <RadioCards name="offerKind" value={field.value} onChange={field.onChange} options={Object.entries(OFFER_OPTIONS).map(([value, o]) => ({ value, ...o }))} columns="sm:grid-cols-5" compact />} />
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-[110px_1fr_1fr]">
            <Field id="currency" label="Currency">
              <Select id="currency" {...reg("currency")}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="originalPrice" label={v.offerKind === "PRICE_DROP" ? "Original price" : "Original price (optional)"} hint="Your usual price for the same thing." error={err("originalPrice")}>
              <Input id="originalPrice" inputMode="decimal" placeholder="0.00" {...reg("originalPrice")} />
            </Field>
            <Field id="dealPrice" label={v.offerKind === "PRICE_DROP" ? "Deal price" : "Deal price (optional)"} error={err("dealPrice")}>
              <Input id="dealPrice" inputMode="decimal" placeholder="0.00" {...reg("dealPrice")} />
            </Field>
          </div>
          {discount !== null ? (
            <p className={cn("flex items-start gap-2 rounded-lg p-3 text-sm", discount >= channel.suspiciousDiscount ? "bg-warning/10" : "bg-muted/60")} role="status">
              {discount >= channel.suspiciousDiscount ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span>
                Buyers will see <strong className="tabular-nums">{Math.round(discount)}% off</strong> ({formatMoney(String(deal), v.currency)} instead of {formatMoney(String(original), v.currency)}). We calculate this for you.
                {discount >= channel.suspiciousDiscount ? " Discounts this large are checked by our team before or after going live. Use a regular price you've actually charged." : ""}
              </span>
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="offerSummary" label={v.offerKind === "PRICE_DROP" || v.offerKind === "FREEBIE" ? "Offer headline (optional)" : "Offer headline"} hint={`${v.offerSummary?.length ?? 0}/80 · Shown on the card, e.g. “20% off all helmets”.`} error={err("offerSummary")}>
              <Input id="offerSummary" maxLength={80} {...reg("offerSummary")} />
            </Field>
            <Field id="couponCode" label="Coupon code (optional)" hint="Buyers can copy it with one tap." error={err("couponCode")}>
              <Input id="couponCode" maxLength={64} className="font-mono uppercase" autoCapitalize="characters" spellCheck={false} {...reg("couponCode")} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">Prices are shown as provided by you. Outlert doesn&apos;t verify them, so keep them accurate: misleading prices are removed.</p>
        </Card>

        <Card id="how" title="How buyers get it">
          <Controller control={form.control} name="redemptionMethod" render={({ field }) => <RadioCards name="redemptionMethod" value={field.value} onChange={field.onChange} options={Object.entries(REDEMPTION_OPTIONS).map(([value, o]) => ({ value, ...o }))} columns="sm:grid-cols-2 lg:grid-cols-4" />} />
          {v.redemptionMethod === "EXTERNAL_LINK" ? (
            <Field id="externalUrl" label="Link to the deal" hint="The exact page where buyers can get this offer." error={err("externalUrl")}>
              <Input id="externalUrl" inputMode="url" placeholder="https://yourshop.com/product" {...reg("externalUrl")} />
            </Field>
          ) : null}
          {v.redemptionMethod === "AFFILIATE_LINK" ? (
            <Field id="affiliateUrl" label="Affiliate link" hint="We label the deal as an affiliate link and add rel=sponsored, as the FTC requires." error={err("affiliateUrl")}>
              <Input id="affiliateUrl" inputMode="url" placeholder="https://store.example.com/item?tag=yourtag" {...reg("affiliateUrl")} />
            </Field>
          ) : null}
          {v.redemptionMethod === "CONTACT_SELLER" ? (
            <Field id="contactPhone" label="Phone for this deal (optional)" hint={channel.hasContact ? "Leave empty to use your channel's contact details." : "Add a number, or add contact details in Channel settings."} error={err("contactPhone")}>
              <Input id="contactPhone" type="tel" placeholder="+1 512 555 0100" {...reg("contactPhone")} />
            </Field>
          ) : null}
          {v.redemptionMethod === "IN_STORE" || v.redemptionMethod === "CONTACT_SELLER" ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-medium">Location</legend>
              <div className="flex flex-col gap-2 text-sm" role="radiogroup" aria-describedby={err("location") ? "location-error" : undefined}>
                {channel.addressLabel ? (
                  <label className="flex items-center gap-2">
                    <input type="radio" value="channel" {...form.register("location")} className="size-4 accent-[var(--primary)]" /> Use my channel&apos;s location ({channel.addressLabel})
                  </label>
                ) : null}
                <label className="flex items-center gap-2">
                  <input type="radio" value="custom" {...form.register("location")} className="size-4 accent-[var(--primary)]" /> A different address for this deal
                </label>
                {v.redemptionMethod === "CONTACT_SELLER" ? (
                  <label className="flex items-center gap-2">
                    <input type="radio" value="none" {...form.register("location")} className="size-4 accent-[var(--primary)]" /> No location (I deliver or ship)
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
                  <Field id="address.line1" label="Street address" error={err("address.line1")} className="sm:col-span-2">
                    <Input id="address.line1" autoComplete="address-line1" {...reg("address.line1")} />
                  </Field>
                  <Field id="address.city" label="City" error={err("address.city")}>
                    <Input id="address.city" autoComplete="address-level2" {...reg("address.city")} />
                  </Field>
                  <Field id="address.region" label="State" error={err("address.region")}>
                    <Select id="address.region" {...reg("address.region")}>
                      <option value="">Choose a state</option>
                      {US_STATES.map(([c, n]) => (
                        <option key={c} value={c}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field id="address.postalCode" label="ZIP code" error={err("address.postalCode")}>
                    <Input id="address.postalCode" autoComplete="postal-code" {...reg("address.postalCode")} />
                  </Field>
                </div>
              ) : null}
            </fieldset>
          ) : null}
        </Card>

        <Card id="photos" title="Photos" description="Deals with a real photo get far more clicks.">
          <Controller
            control={form.control}
            name="images"
            render={({ field }) => <DealImagesField value={field.value ?? []} onChange={(x) => field.onChange(x)} previews={previews} onPreview={(id, url) => setPreviews((p) => ({ ...p, [id]: url }))} error={err("images")} />}
          />
        </Card>

        <Card id="details" title="Dates, stock & terms">
          <div className="grid gap-4 sm:grid-cols-3">
            <Controller
              control={form.control}
              name="startsAt"
              render={({ field }) => (
                <Field id="startsAt" label="Starts (optional)" hint="Leave empty to start now." error={err("startsAt")}>
                  <Input id="startsAt" type="datetime-local" value={toLocalInput(field.value ?? "")} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value).toISOString() : "")} aria-invalid={Boolean(err("startsAt")) || undefined} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="expiresAt"
              render={({ field }) => (
                <Field id="expiresAt" label="Ends (optional)" hint="In your time zone. We hide the deal automatically after this." error={err("expiresAt")}>
                  <Input id="expiresAt" type="datetime-local" value={toLocalInput(field.value ?? "")} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value).toISOString() : "")} aria-invalid={Boolean(err("expiresAt")) || undefined} />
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
          <Field id="terms" label="Terms (optional)" hint="Conditions, exclusions, limits per customer." error={err("terms")}>
            <Textarea id="terms" rows={3} maxLength={3000} {...reg("terms")} />
          </Field>
        </Card>

        <div id="publish" className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          <p className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            {draftLike && channel.reviewFirst ? (
              <>
                <ShieldCheck className="size-4 text-primary" aria-hidden /> New channels&apos; first deals are reviewed before going live, usually within a few hours.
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
          <Button type="submit" disabled={isSubmitting}>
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
          <p className="text-xs text-muted-foreground">Cards show the cover photo, price, your channel and the end date.</p>
        </div>
      </aside>
    </form>
  );
}

function focusFirstError(errs: FieldErrors | Record<string, unknown>) {
  const first = Object.keys(errs)[0];
  if (!first) return;
  const sub = (errs as Record<string, Record<string, unknown>>)[first];
  const id = first === "address" && sub && typeof sub === "object" ? `address.${Object.keys(sub).find((k) => k !== "message" && k !== "type" && k !== "ref") ?? "city"}` : first;
  const el = document.getElementById(id) ?? document.getElementById(first === "images" ? "photos" : first === "location" ? "how" : first);
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (el instanceof HTMLElement && "focus" in el) setTimeout(() => el.focus({ preventScroll: true }), 300);
}

function Card({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32 rounded-xl border bg-card shadow-xs">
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

function RadioCards({ name, value, onChange, options, columns, compact }: { name: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; hint: string }[]; columns: string; compact?: boolean }) {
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
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          <span className="text-sm font-medium">{o.label}</span>
          <span className="text-xs text-muted-foreground">{o.hint}</span>
        </label>
      ))}
    </div>
  );
}
