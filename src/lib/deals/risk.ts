import type { TrustLevel } from "@/generated/prisma/enums";

/**
 * Automated checks run on every publish/renew/material edit (pure part; DB-backed
 * checks live in src/server/modules/moderation/risk.ts). Signals never block on
 * their own: they decide whether a human looks first. Sellers never see codes.
 */
export type RiskSeverity = "INFO" | "WARN" | "HIGH";
export type RiskSignal = { code: string; severity: RiskSeverity; details?: Record<string, unknown> };

export type RiskInput = {
  title: string;
  description: string;
  offerSummary: string | null;
  terms: string | null;
  discountPercent: number | null;
  originalPrice: number | null;
  dealPrice: number | null;
  expiresAt: Date | null;
};

// Payment methods scammers push buyers toward, and pressure phrases.
const OFF_PLATFORM_PAYMENT = /\b(wire transfer|western union|moneygram|gift ?cards?|itunes cards?|steam cards?|crypto(currency)? (payment|only)|pay (in|with) (bitcoin|btc|usdt|crypto)|zelle only|cash ?app only|send (a )?deposit)\b/i;
const PRESSURE = /\b(100% guaranteed|risk[- ]free|act now|only today!{2,}|limited time!{2,}|no questions asked|miracle)\b/i;
const CONTACT_IN_TEXT = /(\+?\d[\d\s().-]{8,}\d)|([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})|(https?:\/\/\S+)/i;

export function textSignals(input: RiskInput, thresholds: { suspicious: number; extreme: number }): RiskSignal[] {
  const out: RiskSignal[] = [];
  const all = [input.title, input.description, input.offerSummary ?? "", input.terms ?? ""].join("\n");

  if (input.discountPercent !== null) {
    if (input.discountPercent >= 90) out.push({ code: "DISCOUNT_IMPLAUSIBLE", severity: "HIGH", details: { discount: input.discountPercent } });
    else if (input.discountPercent >= thresholds.extreme) out.push({ code: "DISCOUNT_EXTREME", severity: "WARN", details: { discount: input.discountPercent } });
    else if (input.discountPercent >= thresholds.suspicious) out.push({ code: "DISCOUNT_HIGH", severity: "INFO", details: { discount: input.discountPercent } });
  }
  if (input.originalPrice !== null && input.originalPrice >= 50_000) out.push({ code: "PRICE_VERY_HIGH", severity: "INFO", details: { originalPrice: input.originalPrice } });
  if (OFF_PLATFORM_PAYMENT.test(all)) out.push({ code: "OFF_PLATFORM_PAYMENT", severity: "HIGH" });
  if (PRESSURE.test(all)) out.push({ code: "PRESSURE_LANGUAGE", severity: "WARN" });
  if (CONTACT_IN_TEXT.test(input.description) || CONTACT_IN_TEXT.test(input.title)) out.push({ code: "CONTACT_IN_TEXT", severity: "INFO" });
  const letters = input.title.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 10 && letters === letters.toUpperCase()) out.push({ code: "TITLE_ALL_CAPS", severity: "INFO" });
  if (/(.)\1{5,}/.test(input.title) || /[!?]{3,}/.test(input.title)) out.push({ code: "TITLE_SPAMMY", severity: "INFO" });
  return out;
}

export type PublishDecision = { outcome: "PUBLISH" | "REVIEW"; reason: string };

/**
 * Hybrid moderation:
 * - RESTRICTED channels: always reviewed.
 * - NEW channels: reviewed until they have `approvalsRequired` approved deals.
 * - STANDARD: published unless a HIGH signal or 2+ WARN signals.
 * - TRUSTED: published unless a HIGH signal.
 * Every published deal stays subject to reports and later removal.
 */
export function decidePublish(input: { trustLevel: TrustLevel; approvedDeals: number; approvalsRequired: number; signals: RiskSignal[] }): PublishDecision {
  const high = input.signals.filter((s) => s.severity === "HIGH").length;
  const warn = input.signals.filter((s) => s.severity === "WARN").length;
  if (input.trustLevel === "RESTRICTED") return { outcome: "REVIEW", reason: "restricted_channel" };
  if (high > 0) return { outcome: "REVIEW", reason: "high_risk_signal" };
  if (input.trustLevel === "NEW" && input.approvedDeals < input.approvalsRequired) return { outcome: "REVIEW", reason: "new_channel" };
  if (input.trustLevel !== "TRUSTED" && warn >= 2) return { outcome: "REVIEW", reason: "multiple_signals" };
  return { outcome: "PUBLISH", reason: "auto" };
}

export function riskScore(signals: RiskSignal[]): number {
  const w = { INFO: 5, WARN: 20, HIGH: 50 } as const;
  return Math.min(100, signals.reduce((n, s) => n + w[s.severity], 0));
}

/** Reasons moderators pick when rejecting; the text is what the seller reads. */
export const REJECTION_REASONS = {
  MISLEADING_PRICE: "The original price or discount looks misleading. Use the regular price you actually charged.",
  MISSING_DETAILS: "Buyers need more detail: what's included, how to get it, and any conditions.",
  BROKEN_LINK: "The link doesn't lead to this offer. Check it opens the right page.",
  PROHIBITED: "This item or service isn't allowed on Outlert.",
  OFF_PLATFORM_PAYMENT: "Deals can't ask buyers to pay by gift card, wire transfer or crypto.",
  DUPLICATE: "This repeats one of your existing deals. Edit that one instead.",
  WRONG_CATEGORY: "This is in the wrong category.",
  IMAGES: "The photos don't show the actual item or offer.",
  OTHER: "This deal doesn't meet our posting rules.",
} as const;
export type RejectionReason = keyof typeof REJECTION_REASONS;
