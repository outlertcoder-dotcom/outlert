import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.STORAGE_LOCAL_DIR = `/tmp/outlert-storage-p9-${process.pid}`;
});
vi.mock("next/cache", () => ({
  cacheLife: () => undefined,
  cacheTag: () => undefined,
  revalidateTag: () => undefined,
  updateTag: () => undefined,
  refresh: () => undefined,
}));

import type { AdminPermission } from "@/generated/prisma/enums";
import {
  addToCollection,
  createCollection,
  getCollection,
  listCollections,
  updateCollection,
} from "@/server/modules/collections/service";
import { forYou, refreshInferredInterests } from "@/server/modules/discovery/recommend";
import { runSearchAlerts, saveSearch } from "@/server/modules/discovery/saved-searches";
import { completeUpload, createUpload } from "@/server/modules/media/service";
import {
  decideVerification,
  readDocument,
  revealRegistration,
  submitVerification,
  verificationQueue,
} from "@/server/modules/trust/verification";
import { verifyLocalUpload, writeLocalIncoming } from "@/server/storage";
import { actorFor, createCategory, createChannel, createDeal, createUser, db, resetDatabase } from "./helpers";

async function staff(perms: AdminPermission[]) {
  const u = await createUser({ platformRole: "ADMIN" });
  await db().adminGrant.createMany({
    data: perms.map((permission) => ({ userId: u.id, permission, grantedById: u.id })),
  });
  return { ...(await actorFor(u.id)), permissions: perms };
}

beforeEach(async () => {
  await resetDatabase();
});

describe("collections", () => {
  it("are private by default, shareable by link, and owner-only to change", async () => {
    const owner = await createUser();
    const other = await createUser();
    const ch = await createChannel((await createUser()).id);
    const cat = await createCategory();
    const deal = await createDeal(ch.id, ch.ownerId, cat.id, { status: "PUBLISHED", publishedAt: new Date() });
    const { id } = await createCollection(owner.id, { name: "  Gifts  ", dealId: deal.id });
    expect((await listCollections(owner.id))[0]).toMatchObject({ name: "Gifts", count: 1, isPublic: false });
    expect(await getCollection(id, other.id)).toBeNull();
    expect(await getCollection(id, null)).toBeNull();
    await expect(addToCollection(other.id, id, deal.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await updateCollection(owner.id, id, { name: "Gifts", isPublic: true });
    const shared = await getCollection(id, null);
    expect(shared?.live.map((d) => d.id)).toEqual([deal.id]);
    expect(shared?.isOwner).toBe(false);
    // Removed deals vanish from shared collections.
    await db().deal.update({ where: { id: deal.id }, data: { status: "REMOVED" } });
    expect((await getCollection(id, null))?.live).toHaveLength(0);
  });
});

describe("for you", () => {
  it("puts followed channels and liked categories first, and explains why", async () => {
    const me = await createUser();
    const liked = await createCategory("bikes");
    const other = await createCategory("food");
    const a = await createChannel((await createUser()).id, "liked_shop");
    const b = await createChannel((await createUser()).id, "followed_shop");
    const c = await createChannel((await createUser()).id, "random_shop");
    const now = new Date();
    await createDeal(a.id, a.ownerId, liked.id, { status: "PUBLISHED", publishedAt: now, title: "Bike deal" });
    await createDeal(b.id, b.ownerId, other.id, { status: "PUBLISHED", publishedAt: now, title: "Followed deal" });
    await createDeal(c.id, c.ownerId, other.id, { status: "PUBLISHED", publishedAt: now, title: "Random deal" });
    await db().userInterest.create({ data: { userId: me.id, categoryId: liked.id, source: "EXPLICIT" } });
    await db().follow.create({ data: { userId: me.id, channelId: b.id } });
    const items = await forYou(me.id, null, { limit: 10 });
    expect(
      items
        .map((i) => i.title)
        .slice(0, 2)
        .sort(),
    ).toEqual(["Bike deal", "Followed deal"]);
    expect(items.find((i) => i.title === "Followed deal")?.why).toBe("From Test Channel, which you follow");
  });

  it("infers interests from behaviour without touching explicit choices", async () => {
    const me = await createUser();
    await db().user.update({ where: { id: me.id }, data: { lastActiveAt: new Date() } });
    const cat = await createCategory("cameras");
    const keep = await createCategory("books");
    const ch = await createChannel((await createUser()).id);
    for (let i = 0; i < 2; i++) {
      const d = await createDeal(ch.id, ch.ownerId, cat.id, {
        status: "PUBLISHED",
        publishedAt: new Date(),
        shortId: `cam${i}xxxx`,
      });
      await db().savedDeal.create({ data: { userId: me.id, dealId: d.id } });
    }
    await db().userInterest.create({ data: { userId: me.id, categoryId: keep.id, source: "EXPLICIT" } });
    await refreshInferredInterests();
    const rows = await db().userInterest.findMany({ where: { userId: me.id } });
    expect(rows.find((r) => r.categoryId === cat.id)).toMatchObject({ source: "INFERRED", weight: 1 });
    expect(rows.find((r) => r.categoryId === keep.id)?.source).toBe("EXPLICIT");
  });
});

describe("saved searches", () => {
  it("dedupes, then alerts once a day about new matches", async () => {
    const me = await createUser();
    const ch = await createChannel((await createUser()).id);
    const cat = await createCategory("phones");
    const s = await saveSearch(me.id, { category: "phones", page: "3", sort: "newest" }, null);
    expect((await saveSearch(me.id, { category: "phones" }, null)).duplicate).toBe(true);
    await db().savedSearch.update({
      where: { id: s.id },
      data: { lastCheckedAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    await createDeal(ch.id, ch.ownerId, cat.id, { status: "PUBLISHED", publishedAt: new Date(Date.now() - 60_000) });
    expect(await runSearchAlerts()).toEqual({ checked: 1, notified: 1 });
    const n = await db().notification.findFirstOrThrow({ where: { userId: me.id, type: "INTEREST_MATCH" } });
    expect(n.title).toContain("1 new deal");
    // Another deal an hour later: no second alert the same day.
    await db().savedSearch.update({
      where: { id: s.id },
      data: { lastCheckedAt: new Date(Date.now() - 2 * 3_600_000) },
    });
    await createDeal(ch.id, ch.ownerId, cat.id, {
      status: "PUBLISHED",
      publishedAt: new Date(Date.now() - 30_000),
      shortId: "second01",
    });
    expect((await runSearchAlerts()).notified).toBe(0);
  });
});

describe("business verification", () => {
  it("accepts private documents, encrypts the registration number, and lets staff decide", async () => {
    const owner = await createUser();
    const ch = await createChannel(owner.id, "verify_me");
    await db().channel.update({ where: { id: ch.id }, data: { kind: "BUSINESS" } });
    const actor = await actorFor(owner.id);
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF");
    const up = await createUpload(actor, {
      purpose: "VERIFICATION_DOC",
      contentType: "application/pdf",
      contentLength: pdf.length,
    });
    const key = verifyLocalUpload(new URL(up.upload.url, "http://x").searchParams, "application/pdf", pdf.length);
    await writeLocalIncoming(key, pdf);
    await completeUpload(actor, up.assetId);
    const asset = await db().mediaAsset.findUniqueOrThrow({ where: { id: up.assetId } });
    expect(asset.storageKey).toBe(`verification/${up.assetId}.pdf`);

    await submitVerification(actor, ch.id, {
      legalName: "Verify Me LLC",
      registrationNumber: "12-3456789",
      documentIds: [up.assetId],
    });
    const stored = await db().businessVerification.findFirstOrThrow({ where: { channelId: ch.id } });
    expect(stored.registrationNumber).not.toContain("3456789");
    expect((await db().channel.findUniqueOrThrow({ where: { id: ch.id } })).verificationStatus).toBe("PENDING");
    await expect(
      submitVerification(actor, ch.id, { legalName: "Again", documentIds: [up.assetId] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const reviewer = await staff(["VERIFICATIONS_DECIDE"]);
    const q = await verificationQueue();
    expect(q[0]?.registrationNumber).toBe("•••• 6789");
    expect(await revealRegistration(reviewer, stored.id)).toBe("12-3456789");
    const doc = await readDocument(reviewer, stored.id, 0);
    expect(doc.mime).toBe("application/pdf");
    await expect(readDocument(await staff(["USERS_VIEW"]), stored.id, 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(decideVerification(reviewer, stored.id, { approve: false, note: "" })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await decideVerification(reviewer, stored.id, { approve: true, note: "" });
    expect((await db().channel.findUniqueOrThrow({ where: { id: ch.id } })).verificationStatus).toBe("VERIFIED");
    expect(await db().auditLog.count({ where: { action: { startsWith: "verification." } } })).toBe(4);
  });
});
