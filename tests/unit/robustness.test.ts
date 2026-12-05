import { describe, expect, it } from "vitest";
import { lookupCacheControl } from "@/lib/cache-control";
import { reviewNote } from "@/lib/deals/review-note";
import { decidePublish } from "@/lib/deals/risk";
import { NOTIFICATION_DEFAULTS } from "@/server/modules/notifications/types";

describe("lookupCacheControl", () => {
  it("caches results for a day at the edge", () => {
    expect(lookupCacheControl(3)).toBe("public, max-age=3600, s-maxage=86400");
  });
  it("caches empty results only for minutes", () => {
    const v = lookupCacheControl(0);
    expect(v).toContain("s-maxage=300");
    expect(v).not.toContain("86400");
  });
});

describe("reviewNote", () => {
  it("explains the first-N rule with progress for NEW channels", () => {
    const n = reviewNote({ trustLevel: "NEW", approvals: 1, required: 3 });
    expect(n.title).toBe("Your first 3 deals are checked by our team");
    expect(n.body).toContain("1 of 3 approved so far");
    expect(n.body).toContain("go live straight away");
  });
  it("uses the singular when only one approval is required", () => {
    expect(reviewNote({ trustLevel: "NEW", approvals: 0, required: 1 }).title).toBe("Your first 1 deal is checked by our team");
  });
  it("restricted channels are always checked", () => {
    expect(reviewNote({ trustLevel: "RESTRICTED", approvals: 9, required: 3 }).title).toMatch(/checked before they go live/);
  });
  it("graduated channels hear about unusual deals, not the first-N rule", () => {
    for (const p of [
      { trustLevel: "NEW" as const, approvals: 3, required: 3 },
      { trustLevel: "STANDARD" as const, approvals: 0, required: 3 },
      { trustLevel: "TRUSTED" as const, approvals: 0, required: 3 },
    ]) {
      expect(reviewNote(p).title).toBe("Some deals get a quick check");
    }
  });
  it("agrees with decidePublish about who is reviewed first", () => {
    for (const trustLevel of ["NEW", "STANDARD", "TRUSTED", "RESTRICTED"] as const) {
      for (const approvals of [0, 2, 3]) {
        const reviewed = decidePublish({ trustLevel, approvedDeals: approvals, approvalsRequired: 3, signals: [] }).outcome === "REVIEW";
        const note = reviewNote({ trustLevel, approvals, required: 3 });
        expect(note.title !== "Some deals get a quick check", `${trustLevel}/${approvals}`).toBe(reviewed);
      }
    }
  });
});

describe("MODERATION_QUEUE notifications", () => {
  it("is a staff-only type delivered in-app and by email by default", () => {
    expect(NOTIFICATION_DEFAULTS.MODERATION_QUEUE).toMatchObject({ inApp: true, email: true, audience: "staff" });
  });
});
