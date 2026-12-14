import { describe, expect, it } from "vitest";
import { dealEndOn, dealEndOnDate, easternDate, formatDealEnd } from "@/lib/deals/expiry";
import { dealInputSchema, dealRules, emptyDealForm } from "@/lib/validation/deal";
import { publicDealWhere } from "@/server/db/filters";

describe("deal end time (11:59 PM Eastern)", () => {
  it("uses 11:59 PM EST in winter and EDT in summer", () => {
    expect(dealEndOnDate("2026-12-20")!.toISOString()).toBe("2026-12-21T04:59:00.000Z"); // EST = UTC-5
    expect(dealEndOnDate("2026-07-04")!.toISOString()).toBe("2026-07-05T03:59:00.000Z"); // EDT = UTC-4
    // Daylight-saving change days.
    expect(dealEndOnDate("2026-03-08")!.toISOString()).toBe("2026-03-09T03:59:00.000Z");
    expect(dealEndOnDate("2026-11-01")!.toISOString()).toBe("2026-11-02T04:59:00.000Z");
  });
  it("snaps any instant to 11:59 PM on its Eastern calendar date", () => {
    // 2026-12-21 02:00 UTC is still Dec 20 in New York.
    expect(dealEndOn(new Date("2026-12-21T02:00:00Z")).toISOString()).toBe("2026-12-21T04:59:00.000Z");
    // Midnight UTC Dec 20 is the evening of Dec 19 in New York.
    expect(dealEndOn(new Date("2026-12-20T00:00:00Z")).toISOString()).toBe("2026-12-20T04:59:00.000Z");
    // Idempotent.
    const end = dealEndOnDate("2026-12-20")!;
    expect(dealEndOn(end).getTime()).toBe(end.getTime());
    expect(easternDate(end)).toBe("2026-12-20");
  });
  it("rejects malformed dates and labels the end in ET", () => {
    expect(dealEndOnDate("2026-02-30")).toBeNull();
    expect(dealEndOnDate("20-12-2026")).toBeNull();
    expect(formatDealEnd("2026-12-21T04:59:00.000Z")).toBe("Dec 20, 2026, 11:59 PM ET");
  });
  it("normalises the editor value whatever time the browser sent", () => {
    const now = new Date("2026-12-14T15:00:00Z");
    const form = {
      ...emptyDealForm({ hasChannelAddress: true }),
      title: "Bike tune-up special",
      description: "Full tune-up with brake and gear adjustment, chain clean and safety check.",
      categoryId: "c1",
      originalPrice: "100",
      dealPrice: "80",
      expiresAt: "2026-12-20T09:00:00-08:00",
    };
    const v = dealInputSchema.superRefine(dealRules("publish", now)).parse(form);
    expect(v.expiresAt!.toISOString()).toBe("2026-12-21T04:59:00.000Z");
  });
});

describe("public deal filter", () => {
  it("never lists a deal without an end date or past it", () => {
    const now = new Date("2026-12-14T15:00:00Z");
    const json = JSON.stringify(publicDealWhere(now));
    expect(json).toContain(`"expiresAt":{"gt":"${now.toISOString()}"}`);
    expect(json).not.toContain(`"expiresAt":null`);
  });
});
