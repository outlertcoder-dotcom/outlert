import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  cacheLife: () => undefined,
  cacheTag: () => undefined,
  revalidateTag: () => undefined,
  updateTag: () => undefined,
  refresh: () => undefined,
}));

import type { AdminPermission } from "@/generated/prisma/enums";
import { loadActor } from "@/server/auth/guards";
import { addAdmin, changeRole, setPermissions } from "@/server/modules/admin/team";
import { updateSetting } from "@/server/modules/settings/service";
import { decideAppeal, standingFor, submitAppeal } from "@/server/modules/trust/appeals";
import {
  expireSuspensions,
  reinstateUser,
  removeDeal,
  suspendChannel,
  suspendUser,
  setTrustLevel,
} from "@/server/modules/trust/enforcement";
import { dismissReports, reportQueue, submitReport } from "@/server/modules/trust/reports";
import { createCategory, createChannel, createDeal, createUser, db, resetDatabase } from "./helpers";

async function staff(role: "ADMIN" | "OWNER", perms: AdminPermission[] = []) {
  const u = await createUser({ platformRole: role });
  if (perms.length)
    await db().adminGrant.createMany({
      data: perms.map((permission) => ({ userId: u.id, permission, grantedById: u.id })),
    });
  return {
    ...(await db().user.findUniqueOrThrow({
      where: { id: u.id },
      select: { id: true, platformRole: true, status: true, emailVerified: true },
    })),
    permissions: perms,
  };
}
async function seller(trust: "NEW" | "STANDARD" = "STANDARD") {
  const owner = await createUser();
  const ch = await createChannel(owner.id);
  await db().channel.update({ where: { id: ch.id }, data: { trustLevel: trust } });
  const cat = await createCategory();
  const deal = await createDeal(ch.id, owner.id, cat.id, { status: "PUBLISHED", publishedAt: new Date() });
  return { owner, channel: ch, deal };
}
const T_AND_S: AdminPermission[] = [
  "REPORTS_REVIEW",
  "DEALS_REMOVE",
  "USERS_VIEW",
  "USERS_SUSPEND",
  "CHANNELS_REVIEW",
  "CHANNELS_SUSPEND",
  "APPEALS_DECIDE",
];

beforeEach(async () => {
  await resetDatabase();
});

describe("member reports", () => {
  it("dedupes per member, blocks self-reports, and groups by target", async () => {
    const s = await seller();
    const a = await createUser();
    const r1 = await submitReport(a.id, { dealId: s.deal.id }, { reason: "MISLEADING_DISCOUNT" });
    const r2 = await submitReport(a.id, { dealId: s.deal.id }, { reason: "SPAM" });
    expect(r2).toMatchObject({ id: r1.id, duplicate: true });
    await expect(submitReport(s.owner.id, { dealId: s.deal.id }, { reason: "SPAM" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(submitReport(a.id, { channelId: s.channel.id }, { reason: "OTHER" })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await submitReport(
      (await createUser()).id,
      { dealId: s.deal.id },
      { reason: "FRAUD", details: "asked for gift cards" },
    );
    const q = await reportQueue();
    expect(q.items).toHaveLength(1);
    expect(q.items[0]).toMatchObject({ kind: "deal", reporters: 2, channel: { id: s.channel.id } });
  });

  it("hides a NEW channel's deal after enough reporters, but never an established channel's", async () => {
    const fresh = await seller("NEW");
    const est = await seller("STANDARD");
    let hidden = false;
    for (let i = 0; i < 3; i++) {
      const u = await createUser();
      hidden = (await submitReport(u.id, { dealId: fresh.deal.id }, { reason: "FRAUD" })).hidden || hidden;
      await submitReport(u.id, { dealId: est.deal.id }, { reason: "FRAUD" });
    }
    expect(hidden).toBe(true);
    expect(await db().deal.findUniqueOrThrow({ where: { id: fresh.deal.id } })).toMatchObject({
      status: "PENDING_REVIEW",
      isHiddenPendingReview: true,
    });
    expect((await db().deal.findUniqueOrThrow({ where: { id: est.deal.id } })).status).toBe("PUBLISHED");

    // Dismissing puts the held deal back on show and tells reporters.
    const mod = await staff("ADMIN", ["REPORTS_REVIEW"]);
    const ids = (await db().report.findMany({ where: { dealId: fresh.deal.id } })).map((r) => r.id);
    await dismissReports(mod, ids);
    expect(await db().deal.findUniqueOrThrow({ where: { id: fresh.deal.id } })).toMatchObject({
      status: "PUBLISHED",
      isHiddenPendingReview: false,
    });
    expect(await db().notification.count({ where: { type: "REPORT_UPDATE" } })).toBe(3);
  });
});

describe("removals and appeals", () => {
  it("removes a deal, closes its reports, and an overturned appeal restores it", async () => {
    const s = await seller();
    const reporter = await createUser();
    const rep = await submitReport(reporter.id, { dealId: s.deal.id }, { reason: "FAKE_PRODUCT" });
    const modA = await staff("ADMIN", T_AND_S);
    const modB = await staff("ADMIN", T_AND_S);
    const { actionId } = await removeDeal(modA, s.deal.id, { reason: "COUNTERFEIT", reportIds: [rep.id] });
    expect((await db().deal.findUniqueOrThrow({ where: { id: s.deal.id } })).status).toBe("REMOVED");
    expect((await db().report.findUniqueOrThrow({ where: { id: rep.id } })).status).toBe("ACTIONED");

    const standing = await standingFor(s.owner.id);
    expect(standing.items[0]).toMatchObject({ id: actionId, canAppeal: true });
    await expect(submitAppeal(s.owner.id, actionId, "too short")).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      submitAppeal(reporter.id, actionId, "This is not my deal but I want to appeal anyway."),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const { id: appealId } = await submitAppeal(
      s.owner.id,
      actionId,
      "These are genuine, here is the supplier invoice number 12345.",
    );
    await expect(
      submitAppeal(s.owner.id, actionId, "Second appeal on the same decision, please."),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await expect(decideAppeal(modA, appealId, { decision: "overturn", note: "ok" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await decideAppeal(modB, appealId, { decision: "overturn", note: "Invoice checks out." });
    expect((await db().deal.findUniqueOrThrow({ where: { id: s.deal.id } })).status).toBe("PUBLISHED");
    expect((await db().appeal.findUniqueOrThrow({ where: { id: appealId } })).status).toBe("OVERTURNED");
    expect(
      await db().auditLog.count({ where: { action: { in: ["deal.remove", "deal.restore", "appeal.overturn"] } } }),
    ).toBe(3);
  });

  it("restricting a channel can be appealed and overturning restores the previous level", async () => {
    const s = await seller("STANDARD");
    const modA = await staff("ADMIN", T_AND_S);
    const modB = await staff("ADMIN", T_AND_S);
    await setTrustLevel(modA, s.channel.id, { level: "RESTRICTED", reason: "Too many misleading prices." });
    const action = await db().moderationAction.findFirstOrThrow({ where: { type: "CHANGE_TRUST_LEVEL" } });
    const { id } = await submitAppeal(
      s.owner.id,
      action.id,
      "We fixed every listing and added receipts for the original prices.",
    );
    await decideAppeal(modB, id, { decision: "overturn", note: "Listings look right now." });
    expect((await db().channel.findUniqueOrThrow({ where: { id: s.channel.id } })).trustLevel).toBe("STANDARD");
  });
});

describe("suspensions", () => {
  it("suspends an account, ends its sessions, hides its channel, and reinstating brings both back", async () => {
    const s = await seller();
    await db().session.create({
      data: { id: "s1", token: "t1", userId: s.owner.id, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    const mod = await staff("ADMIN", T_AND_S);
    await suspendUser(mod, s.owner.id, { reason: "SCAM", days: 7, suspendChannels: true });
    expect(await db().session.count({ where: { userId: s.owner.id } })).toBe(0);
    expect((await db().channel.findUniqueOrThrow({ where: { id: s.channel.id } })).status).toBe("SUSPENDED");
    expect((await loadActor(s.owner.id))?.status).toBe("SUSPENDED");
    await reinstateUser(mod, s.owner.id);
    expect((await db().user.findUniqueOrThrow({ where: { id: s.owner.id } })).status).toBe("ACTIVE");
    expect((await db().channel.findUniqueOrThrow({ where: { id: s.channel.id } })).status).toBe("ACTIVE");
  });

  it("respects the hierarchy: admins can't suspend admins or owners, nobody suspends themselves", async () => {
    const mod = await staff("ADMIN", T_AND_S);
    const other = await staff("ADMIN", ["USERS_VIEW"]);
    const owner = await staff("OWNER");
    await expect(suspendUser(mod, other.id, { reason: "ABUSE", days: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(suspendUser(mod, owner.id, { reason: "ABUSE", days: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(suspendUser(mod, mod.id, { reason: "ABUSE", days: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const noPerm = await staff("ADMIN", ["USERS_VIEW"]);
    const s = await seller();
    await expect(suspendChannel(noPerm, s.channel.id, { reason: "SCAM" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("timed suspensions expire on their own", async () => {
    const u = await createUser();
    await db().user.update({
      where: { id: u.id },
      data: { status: "SUSPENDED", suspendedUntil: new Date(Date.now() - 60_000) },
    });
    expect((await loadActor(u.id))?.status).toBe("ACTIVE");
    expect(await expireSuspensions()).toEqual({ reinstated: 1 });
  });
});

describe("team and settings (owner only)", () => {
  it("adds an admin with cleaned permissions, edits them, and protects the last owner", async () => {
    const owner = await staff("OWNER");
    const admin = await staff("ADMIN", ["USERS_VIEW"]);
    const member = await createUser({ email: "new.admin@example.com" });
    await expect(addAdmin(admin, member.email, ["USERS_VIEW"])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await addAdmin(owner, "NEW.ADMIN@example.com", ["ANALYTICS_EXPORT", "NOT_A_PERMISSION"]);
    const grants = (await db().adminGrant.findMany({ where: { userId: member.id } })).map((g) => g.permission).sort();
    expect(grants).toEqual(["ANALYTICS_EXPORT", "ANALYTICS_VIEW"]);
    await setPermissions(owner, member.id, ["AUDIT_VIEW"]);
    expect((await db().adminGrant.findMany({ where: { userId: member.id } })).map((g) => g.permission)).toEqual([
      "AUDIT_VIEW",
    ]);
    await changeRole(owner, member.id, "USER");
    expect(await db().adminGrant.count({ where: { userId: member.id } })).toBe(0);
    await expect(changeRole(owner, owner.id, "ADMIN")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("validates and audits setting changes", async () => {
    const owner = await staff("OWNER");
    await expect(updateSetting(owner.id, "OWNER", "appeals.windowDays", 1)).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(updateSetting(owner.id, "OWNER", "risk.suspiciousDiscountPercent", 95)).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await updateSetting(owner.id, "OWNER", "appeals.windowDays", 45);
    expect((await db().platformSetting.findUniqueOrThrow({ where: { key: "appeals.windowDays" } })).value).toBe(45);
    expect(await db().auditLog.count({ where: { action: "settings.update" } })).toBe(1);
  });
});
