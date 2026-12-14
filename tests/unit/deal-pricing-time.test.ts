import { describe, expect, it } from "vitest";
import { currencyForCountry } from "@/lib/money";
import { gmtOffsetLabel, zonedParts, zonedTimeToUtc } from "@/lib/time";
import { soleZoneForCountry, timeZoneOptions, zoneOption } from "@/lib/timezones";
import {
  computeDiscount,
  dealDiscount,
  draftDealSchema,
  emptyDealForm,
  maxDealPriceFor,
  minDiscountMessage,
  publishDealSchemaFor,
} from "@/lib/validation/deal";

const base = () => ({
  ...emptyDealForm({ hasChannelAddress: false, countryCode: "US" }),
  title: "Trek FX 2 hybrid bike",
  description: "Lightweight hybrid with hydraulic disc brakes, 2024 model, new in box.",
  categoryId: "cat_1",
  redemptionMethod: "EXTERNAL_LINK" as const,
  externalUrl: "https://shop.example.com/fx2",
  location: "none" as const,
  expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
});
const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

describe("minimum discount (deals.minDiscountPercent)", () => {
  const publish = publishDealSchemaFor(10);

  it("passes at exactly the minimum, using the same rounding as computeDiscount", () => {
    expect(computeDiscount(100, 90)).toBe(10);
    expect(publish.safeParse({ ...base(), originalPrice: "100", dealPrice: "90" }).success).toBe(true);
    // 3799 → 3419.10 is exactly 10.00% off.
    expect(publish.safeParse({ ...base(), originalPrice: "3799", dealPrice: "3419.10" }).success).toBe(true);
  });

  it("rejects publishing below it, with the buyer-facing percentage, but drafts may be saved", () => {
    const below = { ...base(), originalPrice: "100", dealPrice: "92" };
    expect(issues(publish.safeParse(below))).toEqual([
      "dealPrice: Buyers will see 8% off — deals need at least 10% off to be published",
    ]);
    // 3420 off 3799 is 9.98% (rounded like computeDiscount): shown as 9.9%, still below 10.
    expect(issues(publish.safeParse({ ...base(), originalPrice: "3799", dealPrice: "3420" }))[0]).toMatch(/9\.9% off/);
    expect(draftDealSchema.safeParse(below).success).toBe(true);
  });

  it("applies to percent-off offers, not to BOGO, free or other offers; 0 turns it off", () => {
    expect(issues(publish.safeParse({ ...base(), offerKind: "PERCENT_OFF", percentOff: "8" }))).toEqual([
      "percentOff: Buyers will see 8% off — deals need at least 10% off to be published",
    ]);
    expect(publish.safeParse({ ...base(), offerKind: "PERCENT_OFF", percentOff: "10%" }).success).toBe(true);
    expect(issues(publish.safeParse({ ...base(), offerKind: "PERCENT_OFF", percentOff: "" }))).toEqual([
      "percentOff: Enter how much is off, e.g. 20",
    ]);
    expect(publish.safeParse({ ...base(), offerKind: "BOGO", offerSummary: "Buy 2, get 1 free" }).success).toBe(true);
    expect(publish.safeParse({ ...base(), offerKind: "FREEBIE", dealPrice: "0" }).success).toBe(true);
    expect(publishDealSchemaFor(0).safeParse({ ...base(), originalPrice: "100", dealPrice: "99" }).success).toBe(true);
  });

  it("suggests the highest deal price that meets the minimum", () => {
    expect(maxDealPriceFor(3799, 10)).toBe(3419.1);
    expect(maxDealPriceFor(100, 10)).toBe(90);
    expect(maxDealPriceFor(19.99, 15)).toBe(16.99);
    expect(computeDiscount(19.99, maxDealPriceFor(19.99, 15))!).toBeGreaterThanOrEqual(15);
    expect(minDiscountMessage(9.96, 10)).toBe("Buyers will see 9.9% off — deals need at least 10% off to be published");
  });

  it("uses the advertised percentage for percent-off offers", () => {
    expect(dealDiscount({ offerKind: "PERCENT_OFF", originalPrice: 100, dealPrice: 50, percentOff: 20 })).toBe(20);
    expect(dealDiscount({ offerKind: "PRICE_DROP", originalPrice: 100, dealPrice: 75, percentOff: null })).toBe(25);
  });
});

describe("currency default", () => {
  it("follows the channel's country", () => {
    expect(["AE", "PK", "SA", "IN", "GB", "DE", "FR", "US", "ZZ"].map(currencyForCountry)).toEqual([
      "AED",
      "PKR",
      "SAR",
      "INR",
      "GBP",
      "EUR",
      "EUR",
      "USD",
      "USD",
    ]);
    expect(emptyDealForm({ hasChannelAddress: true, currency: "AED" }).currency).toBe("AED");
  });
});

describe("wall-clock time in a zone", () => {
  it("converts both ways, including across DST", () => {
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 12, hour: 18, minute: 0 }, "Asia/Dubai").toISOString()).toBe(
      "2026-12-12T14:00:00.000Z",
    );
    expect(zonedTimeToUtc({ year: 2026, month: 12, day: 31, hour: 23, minute: 59 }, "Asia/Karachi").toISOString()).toBe(
      "2026-12-31T18:59:00.000Z",
    );
    expect(zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9, minute: 0 }, "America/New_York").toISOString()).toBe(
      "2026-07-01T13:00:00.000Z",
    );
    expect(
      zonedTimeToUtc({ year: 2026, month: 1, day: 15, hour: 9, minute: 0 }, "America/New_York").toISOString(),
    ).toBe("2026-01-15T14:00:00.000Z");
    expect(zonedParts(new Date("2026-12-12T14:00:00Z"), "Asia/Dubai")).toMatchObject({
      year: 2026,
      month: 12,
      day: 12,
      hour: 18,
      minute: 0,
    });
  });
  it("labels offsets", () => {
    expect(gmtOffsetLabel("Asia/Dubai")).toBe("GMT+04:00");
    expect(gmtOffsetLabel("Asia/Kolkata")).toBe("GMT+05:30");
    expect(gmtOffsetLabel("UTC")).toBe("GMT+00:00");
  });
});

describe("time-zone picker options", () => {
  it("shows friendly labels and finds zones by city, country, name or abbreviation", () => {
    const dubai = zoneOption("Asia/Dubai");
    expect(dubai.label).toBe("(GMT+04:00) Dubai");
    expect(dubai.description).toBe("UAE");
    expect(dubai.keywords).toMatch(/UAE/);
    expect(dubai.keywords).toMatch(/Gulf/);
    const karachi = zoneOption("Asia/Karachi");
    expect(karachi.keywords).toMatch(/PKT/);
    expect(karachi.keywords).toMatch(/Pakistan/);
  });
  it("is sorted by offset and keeps a stored zone the list lacks", () => {
    const list = timeZoneOptions("Asia/Kolkata");
    const offsets = list.map((o) => o.offsetMinutes);
    expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
    expect(list.some((o) => o.value === "Asia/Kolkata")).toBe(true);
  });
  it("suggests the zone of single-zone countries only", () => {
    expect(soleZoneForCountry("AE")).toBe("Asia/Dubai");
    expect(soleZoneForCountry("PK")).toBe("Asia/Karachi");
    expect(soleZoneForCountry("US")).toBeNull();
    expect(["Asia/Calcutta", "Asia/Kolkata"]).toContain(soleZoneForCountry("IN"));
  });
});
