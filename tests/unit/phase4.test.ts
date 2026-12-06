import { describe, expect, it } from "vitest";
import { moneyParts, offerParts } from "@/components/deals/offer";
import { activeFilterCount, filtersToQuery, parseFilters } from "@/lib/deals/filters";
import { boundingBox, distanceMiles, distanceUnit, formatDistance, isValidLatLng } from "@/lib/geo";
import { dealPathSegment, parseDealPathSegment } from "@/lib/slug";
import { locationFromHeaders, parseLocationCookie } from "@/server/modules/geo/viewer-location";

describe("geo math", () => {
  it("haversine distance is within 1% of known values", () => {
    const austin = { lat: 30.2672, lng: -97.7431 };
    const dallas = { lat: 32.7767, lng: -96.797 };
    expect(distanceMiles(austin, dallas)).toBeGreaterThan(180);
    expect(distanceMiles(austin, dallas)).toBeLessThan(184);
    expect(distanceMiles(austin, austin)).toBe(0);
  });
  it("bounding box contains the circle", () => {
    const c = { lat: 47.6, lng: -122.3 };
    const b = boundingBox(c, 25);
    expect(distanceMiles(c, { lat: b.maxLat, lng: c.lng })).toBeCloseTo(25, 0);
    expect(distanceMiles(c, { lat: c.lat, lng: b.maxLng })).toBeGreaterThanOrEqual(24.9);
  });
  it("units and formatting", () => {
    expect(distanceUnit("US")).toBe("mi");
    expect(distanceUnit("de")).toBe("km");
    expect(formatDistance(0.05, "mi")).toBe("< 0.1 mi");
    expect(formatDistance(3.24, "mi")).toBe("3.2 mi");
    expect(formatDistance(10, "km")).toBe("16 km");
    expect(isValidLatLng(91, 0)).toBe(false);
    expect(isValidLatLng(Number.NaN, 0)).toBe(false);
  });
});

describe("viewer location", () => {
  it("parses only well-formed cookies", () => {
    expect(parseLocationCookie(JSON.stringify({ v: 1, everywhere: true }))).toEqual({ v: 1, everywhere: true });
    expect(parseLocationCookie(JSON.stringify({ v: 1, city: "Austin", region: "TX", cc: "US", lat: 30, lng: -97 }))).toMatchObject({ city: "Austin" });
    expect(parseLocationCookie("{not json")).toBeNull();
    expect(parseLocationCookie(JSON.stringify({ v: 1, city: "x", region: null, cc: "US", lat: 999, lng: 0 }))).toBeNull();
    expect(parseLocationCookie(JSON.stringify({ v: 1, city: "<script>".repeat(20), region: null, cc: "US", lat: 0, lng: 0 }))).toBeNull();
  });
  it("reads Vercel geo headers and decodes the city", () => {
    const h = new Headers({ "x-vercel-ip-latitude": "30.27", "x-vercel-ip-longitude": "-97.74", "x-vercel-ip-country": "US", "x-vercel-ip-city": "San%20Marcos", "x-vercel-ip-country-region": "TX" });
    expect(locationFromHeaders(h)).toMatchObject({ city: "San Marcos", region: "TX", countryCode: "US", lat: 30.27 });
    expect(locationFromHeaders(new Headers())).toBeNull();
  });
});

describe("listing filters", () => {
  it("round-trips through the URL and drops defaults", () => {
    const f = parseFilters({ category: "phones", how: "local", minPrice: "10", page: "1", sort: "discount" });
    expect(filtersToQuery(f)).toBe("?category=phones&how=local&minPrice=10&sort=discount");
    expect(filtersToQuery(f, { page: 3 })).toContain("page=3");
    expect(filtersToQuery({})).toBe("");
    expect(activeFilterCount(f)).toBe(3);
  });
  it("rejects injection-shaped values", () => {
    expect(parseFilters({ category: "../../etc" }).category).toBeUndefined();
    expect(parseFilters({ q: "x".repeat(500) }).q).toBeUndefined();
    expect(parseFilters({ q: ["a", "b"] }).q).toBe("a");
  });
});

describe("deal urls", () => {
  it("slug-shortId round trip", () => {
    const seg = dealPathSegment("sony-headphones-279", "jqmsmbj1");
    expect(parseDealPathSegment(seg)).toBe("jqmsmbj1");
    expect(parseDealPathSegment("jqmsmbj1")).toBe("jqmsmbj1");
    expect(parseDealPathSegment("no-id-HERE!")).toBeNull();
  });
});

describe("offer display", () => {
  const base = { offerKind: "PRICE_DROP" as const, offerSummary: null, currency: "USD", originalPrice: "95", dealPrice: "59", discountPercent: 37.89 };
  it("price drop", () => expect(offerParts(base)).toEqual({ price: "$59", was: "$95", pct: "-38%", off: "38% off", label: null }));
  it("keeps cents", () => expect(offerParts({ ...base, dealPrice: "29.99", originalPrice: "42" }).price).toBe("$29.99"));
  it("free and bogo", () => {
    expect(offerParts({ ...base, dealPrice: "0" }).price).toBe("Free");
    expect(offerParts({ ...base, offerKind: "BOGO", dealPrice: null, originalPrice: null, discountPercent: null }).label).toBe("Buy one, get one");
  });
  it("never shows a 'was' price that is lower", () => expect(offerParts({ ...base, originalPrice: "50", dealPrice: "59" }).was).toBeNull());
  it("splits the price for the card", () => {
    expect(moneyParts("4418", "PKR")).toEqual({ prefix: "PKR", amount: "4,418" });
    expect(moneyParts("59", "USD")).toEqual({ prefix: "$", amount: "59" });
    expect(moneyParts("29.9", "USD")).toEqual({ prefix: "$", amount: "29.90" });
    expect(moneyParts("0", "AED")).toEqual({ prefix: "", amount: "Free" });
  });
});
