import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined, refresh: () => undefined }));

import { alertDealSubmitted, moderatorIds, remindStaleReviews } from "@/server/modules/moderation/alerts";
import { createCategory, createChannel, createDeal, createUser, db, resetDatabase } from "./helpers";

let owner: { id: string };
let mod: { id: string };
let plainAdmin: { id: string };
let seller: { id: string };
let channelId: string;
let catId: string;

const queueNotes = (userId: string) => db().notification.findMany({ where: { userId, type: "MODERATION_QUEUE" } });

beforeAll(async () => {
  await resetDatabase();
  owner = await createUser({ platformRole: "OWNER" });
  mod = await createUser({ platformRole: "ADMIN" });
  plainAdmin = await createUser({ platformRole: "ADMIN" });
  await createUser({ platformRole: "OWNER", status: "SUSPENDED" });
  await db().adminGrant.create({ data: { userId: mod.id, permission: "DEALS_MODERATE", grantedById: owner.id } });
  await db().adminGrant.create({ data: { userId: plainAdmin.id, permission: "REPORTS_REVIEW", grantedById: owner.id } });
  seller = await createUser();
  channelId = (await createChannel(seller.id)).id;
  catId = (await createCategory("alerts")).id;
});

describe("moderator alerts", () => {
  it("targets active owners and admins with DEALS_MODERATE only", async () => {
    const ids = await moderatorIds();
    expect(ids.sort()).toEqual([owner.id, mod.id].sort());
  });

  it("alerts moderators once per day when deals enter review", async () => {
    const now = new Date("2026-12-05T09:00:00Z");
    const a = await createDeal(channelId, seller.id, catId, { status: "PENDING_REVIEW", title: "Peanut butter" });
    const b = await createDeal(channelId, seller.id, catId, { status: "PENDING_REVIEW" });
    expect(await alertDealSubmitted(a.id, now)).toBe(2);
    expect(await alertDealSubmitted(b.id, now)).toBe(0); // deduped for the day
    const [n] = await queueNotes(mod.id);
    expect(n).toMatchObject({ href: "/admin/moderation", title: "A deal is waiting for review" });
    expect(n!.body).toContain("Peanut butter");
    expect(await queueNotes(plainAdmin.id)).toHaveLength(0);
    expect(await queueNotes(seller.id)).toHaveLength(0);
  });

  it("does nothing for deals that are not in review", async () => {
    const live = await createDeal(channelId, seller.id, catId, { status: "PUBLISHED" });
    expect(await alertDealSubmitted(live.id, new Date("2026-12-06T09:00:00Z"))).toBe(0);
  });

  it("reminds about deals waiting over 12 hours, once per day", async () => {
    await db().notification.deleteMany({ where: { type: "MODERATION_QUEUE" } });
    const now = new Date("2026-12-07T06:00:00Z");
    await db().deal.updateMany({ where: { status: "PENDING_REVIEW" }, data: { statusChangedAt: new Date("2026-12-05T06:00:00Z") } });
    expect(await remindStaleReviews(now)).toBe(2);
    expect(await remindStaleReviews(now)).toBe(0);
    const [n] = await queueNotes(owner.id);
    expect(n!.title).toBe("2 deals have waited over 12 hours for review");
    expect(n!.body).toContain("2 days");
  });

  it("stays quiet when nothing is stale", async () => {
    await db().deal.updateMany({ where: { status: "PENDING_REVIEW" }, data: { statusChangedAt: new Date("2026-12-08T01:00:00Z") } });
    expect(await remindStaleReviews(new Date("2026-12-08T06:00:00Z"))).toBe(0);
  });
});
