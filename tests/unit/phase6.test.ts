import { describe, expect, it } from "vitest";
import { canModerator, canSeller, sellerActionsFor } from "@/lib/deals/lifecycle";
import { decidePublish, riskScore, textSignals } from "@/lib/deals/risk";
import { computeDiscount, dealInputSchema, dealRules, emptyDealForm, publishDealSchema } from "@/lib/validation/deal";

const base = {
  title: "Bike tune-up special",
  description: "Full tune-up with brake and gear adjustment, chain clean and safety check.",
  offerSummary: null,
  terms: null,
  discountPercent: 20,
  originalPrice: 100,
  dealPrice: 80,
  expiresAt: null,
};
const T = { suspicious: 60, extreme: 80 };

describe("deal lifecycle", () => {
  it("allows only legal seller transitions", () => {
    expect(canSeller("pause", "PUBLISHED")).toBe(true);
    expect(canSeller("pause", "DRAFT")).toBe(false);
    expect(canSeller("resume", "PAUSED")).toBe(true);
    expect(canSeller("edit", "REMOVED")).toBe(false);
    expect(canSeller("delete", "REMOVED")).toBe(false);
    expect(canSeller("delete", "PENDING_REVIEW")).toBe(false);
    expect(canSeller("renew", "EXPIRED")).toBe(true);
    expect(canSeller("submit", "PUBLISHED")).toBe(false);
    expect(sellerActionsFor("PUBLISHED")).toEqual(["edit", "pause", "archive", "delete"]);
  });
  it("moderators act only on the right states", () => {
    expect(canModerator("approve", "PENDING_REVIEW")).toBe(true);
    expect(canModerator("approve", "PUBLISHED")).toBe(false);
    expect(canModerator("reinstate", "REMOVED")).toBe(true);
  });
});

describe("risk checks", () => {
  it("flags discounts by size", () => {
    expect(textSignals({ ...base, discountPercent: 65 }, T).map((s) => s.code)).toEqual(["DISCOUNT_HIGH"]);
    expect(textSignals({ ...base, discountPercent: 85 }, T)[0]).toMatchObject({
      code: "DISCOUNT_EXTREME",
      severity: "WARN",
    });
    expect(textSignals({ ...base, discountPercent: 95 }, T)[0]).toMatchObject({
      code: "DISCOUNT_IMPLAUSIBLE",
      severity: "HIGH",
    });
  });
  it("flags off-platform payment, pressure and spammy titles", () => {
    const s = textSignals(
      { ...base, title: "AMAZING DEAL!!! BUY NOW", description: "Pay by gift card only. 100% guaranteed." },
      T,
    ).map((x) => x.code);
    expect(s).toEqual(
      expect.arrayContaining(["OFF_PLATFORM_PAYMENT", "PRESSURE_LANGUAGE", "TITLE_ALL_CAPS", "TITLE_SPAMMY"]),
    );
    expect(textSignals(base, T)).toEqual([]);
  });
  it("decides by trust level", () => {
    const warn = [
      { code: "A", severity: "WARN" as const },
      { code: "B", severity: "WARN" as const },
    ];
    const high = [{ code: "H", severity: "HIGH" as const }];
    expect(decidePublish({ trustLevel: "STANDARD", approvedDeals: 0, approvalsRequired: 3, signals: [] }).outcome).toBe(
      "PUBLISH",
    );
    expect(
      decidePublish({ trustLevel: "STANDARD", approvedDeals: 0, approvalsRequired: 3, signals: warn }).outcome,
    ).toBe("REVIEW");
    expect(
      decidePublish({ trustLevel: "TRUSTED", approvedDeals: 0, approvalsRequired: 3, signals: warn }).outcome,
    ).toBe("PUBLISH");
    expect(
      decidePublish({ trustLevel: "TRUSTED", approvedDeals: 9, approvalsRequired: 3, signals: high }).outcome,
    ).toBe("REVIEW");
    expect(decidePublish({ trustLevel: "NEW", approvedDeals: 2, approvalsRequired: 3, signals: [] })).toEqual({
      outcome: "REVIEW",
      reason: "new_channel",
    });
    expect(decidePublish({ trustLevel: "NEW", approvedDeals: 3, approvalsRequired: 3, signals: [] }).outcome).toBe(
      "PUBLISH",
    );
    expect(
      decidePublish({ trustLevel: "RESTRICTED", approvedDeals: 50, approvalsRequired: 3, signals: [] }).outcome,
    ).toBe("REVIEW");
    expect(riskScore([...warn, ...high, ...high])).toBe(100);
  });
});

describe("deal input", () => {
  const now = new Date("2026-11-21T12:00:00Z");
  const valid = {
    ...emptyDealForm({ hasChannelAddress: true }),
    title: "Bike tune-up special",
    description: base.description,
    categoryId: "c1",
    originalPrice: "$1,200.00",
    dealPrice: "899.5",
    expiresAt: "2026-11-28T12:00:00Z",
  };
  const pub = dealInputSchema.superRefine(dealRules("publish", now));

  it("normalizes money and computes discounts exactly", () => {
    const v = publishDealSchema.parse({ ...valid, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() });
    expect(v.originalPrice).toBe(1200);
    expect(v.dealPrice).toBe(899.5);
    expect(computeDiscount(400, 299.5)).toBe(25.13);
    expect(computeDiscount(100, 0)).toBe(100);
    expect(computeDiscount(0, 0)).toBeNull();
    expect(computeDiscount(50, 60)).toBeNull();
  });
  it("rejects bad prices, links and dates", () => {
    const err = (over: object) => Object.keys(pub.safeParse({ ...valid, ...over }).error?.flatten().fieldErrors ?? {});
    expect(err({ dealPrice: "1300" })).toContain("dealPrice");
    expect(err({ originalPrice: "12.345" })).toContain("originalPrice");
    expect(err({ redemptionMethod: "EXTERNAL_LINK", externalUrl: "" })).toContain("externalUrl");
    expect(err({ redemptionMethod: "AFFILIATE_LINK", affiliateUrl: "http://192.168.0.1/a" })).toContain("affiliateUrl");
    // Ends at 11:59 PM Eastern on the chosen date, so only a past date is "not in the future".
    expect(err({ expiresAt: "2026-11-20T12:00:00Z" })).toContain("expiresAt");
    expect(err({ expiresAt: "2028-01-01T00:00:00Z" })).toContain("expiresAt");
    expect(err({ startsAt: "2026-12-10T00:00:00Z", expiresAt: "2026-12-05T00:00:00Z" })).toContain("expiresAt");
    expect(err({ offerKind: "PERCENT_OFF", originalPrice: "", dealPrice: "", offerSummary: "" })).toContain(
      "percentOff",
    );
    expect(err({ offerKind: "OTHER", originalPrice: "", dealPrice: "", offerSummary: "" })).toContain("offerSummary");
    expect(err({ availability: "SOLD_OUT" })).toContain("availability");
    expect(err({ couponCode: "BAD CODE!" })).toContain("couponCode");
    expect(err({})).toEqual([]);
    // Every deal needs an end date to go live; drafts may leave it empty.
    expect(err({ expiresAt: "" })).toContain("expiresAt");
    expect(dealInputSchema.superRefine(dealRules("draft", now)).safeParse({ ...valid, expiresAt: "" }).success).toBe(
      true,
    );
  });
});
