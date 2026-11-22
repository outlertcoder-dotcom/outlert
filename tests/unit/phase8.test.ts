import { describe, expect, it } from "vitest";
import {
  isAppealable,
  isSuspensionActive,
  REPORT_REASONS,
  REMOVAL_LABEL,
  REMOVAL_REASONS,
} from "@/lib/moderation/policy";
import { EDITABLE_SETTINGS, validateSetting } from "@/lib/settings-registry";

const NOW = new Date("2026-11-21T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("appeals policy", () => {
  it("allows appeals on removals and warnings inside the window only", () => {
    expect(isAppealable({ type: "REMOVE_DEAL", createdAt: daysAgo(3) }, 30, NOW)).toBe(true);
    expect(isAppealable({ type: "WARN_USER", createdAt: daysAgo(31) }, 30, NOW)).toBe(false);
    expect(isAppealable({ type: "APPROVE_DEAL", createdAt: daysAgo(1) }, 30, NOW)).toBe(false);
    expect(isAppealable({ type: "RESTORE_DEAL", createdAt: daysAgo(1) }, 30, NOW)).toBe(false);
  });
  it("only trust changes that restricted a channel can be appealed", () => {
    expect(
      isAppealable(
        { type: "CHANGE_TRUST_LEVEL", createdAt: daysAgo(1), metadata: { from: "STANDARD", to: "RESTRICTED" } },
        30,
        NOW,
      ),
    ).toBe(true);
    expect(
      isAppealable(
        { type: "CHANGE_TRUST_LEVEL", createdAt: daysAgo(1), metadata: { from: "NEW", to: "STANDARD" } },
        30,
        NOW,
      ),
    ).toBe(false);
  });
});

describe("suspensions", () => {
  it("timed suspensions end on their date; bans and open-ended ones don't", () => {
    expect(isSuspensionActive({ status: "SUSPENDED", suspendedUntil: daysAgo(-1) }, NOW)).toBe(true);
    expect(isSuspensionActive({ status: "SUSPENDED", suspendedUntil: daysAgo(1) }, NOW)).toBe(false);
    expect(isSuspensionActive({ status: "SUSPENDED", suspendedUntil: null }, NOW)).toBe(true);
    expect(isSuspensionActive({ status: "BANNED", suspendedUntil: null }, NOW)).toBe(true);
    expect(isSuspensionActive({ status: "ACTIVE", suspendedUntil: null }, NOW)).toBe(false);
  });
});

describe("vocabulary", () => {
  it("every report and removal reason has member-facing text", () => {
    for (const r of Object.values(REPORT_REASONS)) expect(r.label.length && r.help.length).toBeTruthy();
    expect(Object.keys(REMOVAL_LABEL).sort()).toEqual(Object.keys(REMOVAL_REASONS).sort());
  });
});

describe("owner settings", () => {
  it("accepts whole numbers inside bounds only", () => {
    expect(validateSetting("appeals.windowDays", "45")).toEqual({ ok: true, value: 45 });
    expect(validateSetting("appeals.windowDays", 2).ok).toBe(false);
    expect(validateSetting("appeals.windowDays", 1.5).ok).toBe(false);
    expect(validateSetting("appeals.windowDays", "ten").ok).toBe(false);
    expect(validateSetting("ranking.weights", 1).ok).toBe(false);
  });
  it("every editable setting has sane bounds", () => {
    for (const s of EDITABLE_SETTINGS) expect(s.min).toBeLessThan(s.max);
  });
});
