import { describe, expect, it } from "vitest";
import { createShortId, dealPathSegment, normalizeHandle, parseDealPathSegment, slugify } from "@/lib/slug";

describe("slugify", () => {
  it("makes URL-safe words", () => {
    expect(slugify("50% off Nike Air Max!")).toBe("50-off-nike-air-max");
    expect(slugify("Café & Crêpes")).toBe("cafe-and-crepes");
    expect(slugify("   ")).toBe("deal");
  });
  it("truncates at a word boundary", () => {
    const s = slugify("an extremely long title that keeps going and going well past the sixty character limit");
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith("-")).toBe(false);
  });
});

describe("deal path segments", () => {
  it("round-trips slug + shortId", () => {
    const id = createShortId();
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(parseDealPathSegment(dealPathSegment("nike-air-max", id))).toBe(id);
  });
  it("accepts a bare shortId and rejects junk", () => {
    expect(parseDealPathSegment("abc12345")).toBe("abc12345");
    expect(parseDealPathSegment("no")).toBeNull();
    expect(parseDealPathSegment("../../etc")).toBeNull();
  });
});

describe("normalizeHandle", () => {
  it("lowercases and strips @", () => {
    expect(normalizeHandle("@PizzaPalace")).toBe("pizzapalace");
    expect(normalizeHandle("joes_deals")).toBe("joes_deals");
  });
  it("rejects invalid or reserved handles", () => {
    expect(normalizeHandle("ab")).toBeNull();
    expect(normalizeHandle("_leading")).toBeNull();
    expect(normalizeHandle("has space")).toBeNull();
    expect(normalizeHandle("admin")).toBeNull();
    expect(normalizeHandle("a".repeat(31))).toBeNull();
  });
});
