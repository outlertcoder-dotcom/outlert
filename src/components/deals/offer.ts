import { formatMoney as fullMoney, formatPercent } from "@/lib/money";

/** "$5" instead of "$5.00"; keeps cents when there are any. */
const formatMoney = (v: string, currency: string) => {
  const s = fullMoney(v, currency);
  return Number(v) % 1 === 0 ? s.replace(/[.,]00(?=\D*$)/, "") : s;
};
import type { DealCard } from "@/server/modules/deals/types";

/** The headline offer for a card/detail: "$59" + "$95" struck, or "BOGO", "20% off"… */
export function offerParts(
  d: Pick<DealCard, "offerKind" | "offerSummary" | "currency" | "originalPrice" | "dealPrice" | "discountPercent">,
) {
  const price =
    d.dealPrice !== null ? (Number(d.dealPrice) === 0 ? "Free" : formatMoney(d.dealPrice, d.currency)) : null;
  const was =
    d.originalPrice !== null && d.dealPrice !== null && Number(d.originalPrice) > Number(d.dealPrice)
      ? formatMoney(d.originalPrice, d.currency)
      : null;
  const pct =
    d.discountPercent !== null && d.discountPercent >= 1 ? `-${formatPercent(Math.round(d.discountPercent))}` : null;
  const label =
    d.offerSummary ??
    (d.offerKind === "BOGO"
      ? "Buy one, get one"
      : d.offerKind === "FREEBIE"
        ? "Free"
        : d.offerKind === "PERCENT_OFF" && pct
          ? `${pct.slice(1)} off`
          : null);
  const off = d.discountPercent !== null && d.discountPercent >= 1 ? `${formatPercent(Math.round(d.discountPercent))} off` : null;
  return { price, was, pct, off, label };
}

/**
 * Price split for the Amazon-style card: small currency prefix + large amount ("PKR" + "4,418", "$" + "59").
 * "Free" for zero; drops ".00" like formatMoney above. Locale-aware via Intl parts.
 */
export function moneyParts(value: string, currency: string): { prefix: string; amount: string } {
  const n = Number(value);
  if (n === 0) return { prefix: "", amount: "Free" };
  const parts = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    ...(n % 1 === 0 ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).formatToParts(n);
  const prefix = parts.filter((p) => p.type === "currency").map((p) => p.value).join("").trim();
  const amount = parts.filter((p) => p.type !== "currency" && p.type !== "literal").map((p) => p.value).join("");
  return { prefix, amount };
}

export const REDEMPTION_LABEL = {
  EXTERNAL_LINK: "Shop now",
  AFFILIATE_LINK: "Shop now",
  CONTACT_SELLER: "Contact seller",
  IN_STORE: "In store",
} as const;
