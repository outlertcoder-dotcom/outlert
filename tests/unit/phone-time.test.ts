import { describe, expect, it } from "vitest";
import { formatPhone, toE164 } from "@/lib/phone";
import { formatDateTime, formatRelative, isValidTimeZone } from "@/lib/time";

describe("phone numbers", () => {
  it("normalizes to E.164 with a default country", () => {
    expect(toE164("(415) 555-2671", "US")).toBe("+14155552671");
    expect(toE164("+44 20 7946 0958", "US")).toBe("+442079460958");
    expect(toE164("020 7946 0958", "GB")).toBe("+442079460958");
    expect(toE164("123", "US")).toBeNull();
  });
  it("formats nationally for same-country viewers, internationally otherwise", () => {
    expect(formatPhone("+14155552671", "US")).toBe("(415) 555-2671");
    expect(formatPhone("+442079460958", "US")).toBe("+44 20 7946 0958");
  });
});

describe("time", () => {
  it("validates IANA zones", () => {
    expect(isValidTimeZone("America/Chicago")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });
  it("formats in the viewer's zone, not the server's", () => {
    const instant = "2026-11-20T02:30:00Z";
    expect(formatDateTime(instant, { timeZone: "America/Los_Angeles", style: "date" })).toBe("Nov 19, 2026");
    expect(formatDateTime(instant, { timeZone: "Asia/Karachi", style: "date" })).toBe("Nov 20, 2026");
  });
  it("formats relative time deterministically", () => {
    const now = new Date("2026-11-18T12:00:00Z");
    expect(formatRelative("2026-11-18T09:00:00Z", now)).toBe("3 hours ago");
    expect(formatRelative("2026-11-20T12:00:00Z", now)).toBe("in 2 days");
    expect(formatRelative("2026-11-18T11:59:40Z", now)).toBe("just now");
  });
});
