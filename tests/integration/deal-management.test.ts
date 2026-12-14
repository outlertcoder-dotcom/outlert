import { beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.STORAGE_LOCAL_DIR = `/tmp/outlert-storage-deals-${process.pid}`;
});
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined, refresh: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<Record<string, unknown>>()), after: () => { throw new Error("no request scope"); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0 Chrome/130" }), cookies: async () => ({ get: () => undefined }) }));

import sharp from "sharp";
import { emptyDealForm, type DealFormInput } from "@/lib/validation/deal";
import { expireDeals, savedDealReminders } from "@/server/modules/deals/jobs";
import { changeDealStatus, duplicateDeal, getEditableDeal, listOwnDeals, saveDeal } from "@/server/modules/deals/manage";
import { fanOutNewDeal } from "@/server/modules/deals/fanout";
import { getPublicDeal, listDeals } from "@/server/modules/deals/queries";
import { completeUpload, createUpload } from "@/server/modules/media/service";
import { approveDeal, moderationQueue, rejectDeal } from "@/server/modules/moderation/service";
import { verifyLocalUpload, writeLocalIncoming } from "@/server/storage";
import { fixtureRows, loadCities } from "../../scripts/import-cities";
import { actorFor, createCategory, createUser, db, resetDatabase } from "./helpers";

let catId: string;
let seq = 0;

async function seller(trust: "NEW" | "STANDARD" | "TRUSTED" | "RESTRICTED" = "STANDARD", opts: { phone?: string; address?: boolean } = {}) {
  const user = await createUser();
  const address = opts.address === false ? null : await db().address.create({ data: { city: "Austin", region: "TX", countryCode: "US", postalCode: "78701", latitude: 30.27, longitude: -97.74 } });
  const channel = await db().channel.create({ data: { ownerId: user.id, handle: `seller_${++seq}_${process.pid % 1000}`, name: `Seller ${seq}`, trustLevel: trust, addressId: address?.id ?? null, phoneE164: opts.phone ?? "+15125550100" } });
  return { user, actor: await actorFor(user.id), channel };
}

function form(over: Partial<DealFormInput> = {}): DealFormInput {
  return {
    ...emptyDealForm({ hasChannelAddress: true }),
    title: `Refurbished phone special ${++seq}`,
    description: "Grade A refurbished phone with a 12-month warranty and a new battery included.",
    categoryId: catId,
    originalPrice: "400",
    dealPrice: "299",
    redemptionMethod: "IN_STORE",
    location: "channel",
    expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    ...over,
  };
}

async function dealImage(actor: Awaited<ReturnType<typeof actorFor>>) {
  const png = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#48a" } }).png().toBuffer());
  const { assetId, upload } = await createUpload(actor, { purpose: "DEAL_IMAGE", contentType: "image/png", contentLength: png.length });
  await writeLocalIncoming(verifyLocalUpload(new URL(upload.url, "http://x").searchParams, "image/png", png.length), png);
  await completeUpload(actor, assetId);
  return assetId;
}

beforeAll(async () => {
  await resetDatabase();
  catId = (await createCategory("phones-dm")).id;
});

describe("create & publish", () => {
  it("saves a lenient draft, then validates fully on publish", async () => {
    const { actor } = await seller();
    const draft = await saveDeal(actor, { data: form({ description: "", originalPrice: "", dealPrice: "", offerKind: "OTHER" }), intent: "draft" });
    expect(draft.status).toBe("DRAFT");
    await expect(saveDeal(actor, { dealId: draft.dealId, data: form({ description: "short", originalPrice: "", dealPrice: "", offerKind: "OTHER" }), intent: "publish" })).rejects.toMatchObject({
      code: "VALIDATION",
      fieldErrors: { description: expect.any(Array), offerSummary: expect.any(Array) },
    });
  });

  it("computes the discount itself and enforces pricing integrity", async () => {
    const { actor } = await seller();
    const r = await saveDeal(actor, { data: form({ originalPrice: "400", dealPrice: "299.50" }), intent: "publish" });
    const d = await db().deal.findUniqueOrThrow({ where: { id: r.dealId } });
    expect(Number(d.discountPercent)).toBe(25.13);
    await expect(saveDeal(actor, { data: form({ originalPrice: "100", dealPrice: "150" }), intent: "draft" })).rejects.toMatchObject({ fieldErrors: { dealPrice: expect.any(Array) } });
    await expect(saveDeal(actor, { data: form({ originalPrice: "abc" }), intent: "draft" })).rejects.toMatchObject({ fieldErrors: { originalPrice: expect.any(Array) } });
  });

  it("STANDARD clean deal publishes immediately and is public; NEW goes to review", async () => {
    const std = await seller("STANDARD");
    const live = await saveDeal(std.actor, { data: form(), intent: "publish" });
    expect(live).toMatchObject({ status: "PUBLISHED", decision: { outcome: "PUBLISH" } });
    expect(await getPublicDeal(live.shortId)).not.toBeNull();
    expect((await db().channel.findUniqueOrThrow({ where: { id: std.channel.id } })).activeDealCount).toBe(1);

    const fresh = await seller("NEW");
    const pending = await saveDeal(fresh.actor, { data: form(), intent: "publish" });
    expect(pending).toMatchObject({ status: "PENDING_REVIEW", decision: { reason: "new_channel" } });
    expect(await getPublicDeal(pending.shortId)).toBeNull();
  });

  it("risky text goes to review even for trusted sellers", async () => {
    const { actor } = await seller("TRUSTED");
    const r = await saveDeal(actor, { data: form({ description: "Brand new phones. Pay with gift cards or wire transfer only, shipping same day." }), intent: "publish" });
    expect(r).toMatchObject({ status: "PENDING_REVIEW", decision: { reason: "high_risk_signal" } });
    const signals = await db().dealRiskSignal.findMany({ where: { dealId: r.dealId, clearedAt: null } });
    expect(signals.map((s) => s.code)).toContain("OFF_PLATFORM_PAYMENT");
  });

  it("method-specific requirements: links, location, contact", async () => {
    const noContact = await seller("STANDARD", { phone: "", address: false });
    await db().channel.update({ where: { id: noContact.channel.id }, data: { phoneE164: null } });
    await expect(saveDeal(noContact.actor, { data: form({ redemptionMethod: "EXTERNAL_LINK", externalUrl: "" }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { externalUrl: expect.any(Array) } });
    await expect(saveDeal(noContact.actor, { data: form({ redemptionMethod: "EXTERNAL_LINK", externalUrl: "bit.ly/x" }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { externalUrl: expect.any(Array) } });
    await expect(saveDeal(noContact.actor, { data: form({ redemptionMethod: "CONTACT_SELLER", location: "none" }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { contactPhone: expect.any(Array) } });
    await expect(saveDeal(noContact.actor, { data: form({ redemptionMethod: "IN_STORE", location: "channel" }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { location: expect.any(Array) } });
    const ok = await saveDeal(noContact.actor, { data: form({ redemptionMethod: "AFFILIATE_LINK", affiliateUrl: "https://shop.example.com/item?tag=abc", externalUrl: "https://stale.example.com", location: "none" }), intent: "publish" });
    const d = await db().deal.findUniqueOrThrow({ where: { id: ok.dealId } });
    expect(d).toMatchObject({ affiliateUrl: "https://shop.example.com/item?tag=abc", externalUrl: null, outboundHost: "shop.example.com" });
  });

  it("custom location is geocoded and replaced cleanly", async () => {
    const { actor } = await seller();
    const r = await saveDeal(actor, { data: form({ location: "custom", address: { line1: "1 Main St", cityId: null, city: "Austin", region: "TX", postalCode: "78704", countryCode: "US" } }), intent: "publish" });
    const d = await db().deal.findUniqueOrThrow({ where: { id: r.dealId }, include: { address: true } });
    expect(d.address?.city).toBe("Austin");
    await saveDeal(actor, { dealId: r.dealId, data: form({ title: d.title, location: "channel" }), intent: "publish" });
    expect((await db().deal.findUniqueOrThrow({ where: { id: r.dealId } })).addressId).toBeNull();
    expect(await db().address.count({ where: { id: d.addressId! } })).toBe(0);
  });
});

describe("images", () => {
  it("attaches, reorders and releases photos; rejects other users' photos", async () => {
    const { actor } = await seller();
    const [a, b] = [await dealImage(actor), await dealImage(actor)];
    const r = await saveDeal(actor, { data: form({ images: [{ assetId: a, alt: "front" }, { assetId: b, alt: "" }] }), intent: "publish" });
    expect((await getEditableDeal(actor.id, r.dealId))?.form.images).toEqual([{ assetId: a, alt: "front" }, { assetId: b, alt: "" }]);
    const pub = await getPublicDeal(r.shortId);
    expect(pub?.images).toHaveLength(2);
    expect(pub?.image?.url).toContain(a);

    await saveDeal(actor, { dealId: r.dealId, data: form({ title: pub!.title, images: [{ assetId: b, alt: "" }] }), intent: "publish" });
    expect((await db().mediaAsset.findUniqueOrThrow({ where: { id: a } })).status).toBe("DELETED");

    const other = await seller();
    const theirs = await dealImage(other.actor);
    await expect(saveDeal(actor, { data: form({ images: [{ assetId: theirs, alt: "" }] }), intent: "draft" })).rejects.toMatchObject({ fieldErrors: { images: expect.any(Array) } });
    // An image already on one deal can't be reused on another.
    await expect(saveDeal(actor, { data: form({ images: [{ assetId: b, alt: "" }] }), intent: "draft" })).rejects.toMatchObject({ fieldErrors: { images: expect.any(Array) } });
  });
});

describe("lifecycle", () => {
  it("pause → resume, archive → restore, delete; foreign deals are invisible", async () => {
    const { actor, channel } = await seller();
    const r = await saveDeal(actor, { data: form(), intent: "publish" });
    await changeDealStatus(actor, r.dealId, "pause");
    expect(await getPublicDeal(r.shortId)).toBeNull();
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).activeDealCount).toBe(0);
    await changeDealStatus(actor, r.dealId, "resume");
    expect((await getPublicDeal(r.shortId))?.expired).toBe(false);
    await expect(changeDealStatus(actor, r.dealId, "restore")).rejects.toMatchObject({ code: "CONFLICT" });
    await changeDealStatus(actor, r.dealId, "archive");
    expect((await changeDealStatus(actor, r.dealId, "restore")).status).toBe("DRAFT");

    const intruder = await seller();
    await expect(changeDealStatus(intruder.actor, r.dealId, "pause")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveDeal(intruder.actor, { dealId: r.dealId, data: form(), intent: "draft" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getEditableDeal(intruder.actor.id, r.dealId)).toBeNull();

    await changeDealStatus(actor, r.dealId, "delete");
    expect(await getEditableDeal(actor.id, r.dealId)).toBeNull();
    expect(await db().auditLog.count({ where: { entityId: r.dealId, action: { startsWith: "deal." } } })).toBeGreaterThanOrEqual(6);
  });

  it("material edits of a live deal by a NEW channel go back to review; minor edits don't", async () => {
    const { actor, channel } = await seller("STANDARD");
    const r = await saveDeal(actor, { data: form({ title: "Phone case bundle deal" }), intent: "publish" });
    await db().channel.update({ where: { id: channel.id }, data: { trustLevel: "NEW" } });
    const minor = await saveDeal(actor, { dealId: r.dealId, data: form({ title: "Phone case bundle deal", terms: "While stock lasts" }), intent: "publish" });
    expect(minor.status).toBe("PUBLISHED");
    const major = await saveDeal(actor, { dealId: r.dealId, data: form({ title: "Phone case bundle deal", dealPrice: "199" }), intent: "publish" });
    expect(major.status).toBe("PENDING_REVIEW");
  });

  it("expiry job expires deals, counts update, and renew brings them back", async () => {
    const { actor, channel } = await seller();
    const r = await saveDeal(actor, { data: form({ expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString() }), intent: "publish" });
    const later = new Date(Date.now() + 3 * 86_400_000);
    expect(await expireDeals(later)).toBeGreaterThanOrEqual(1);
    expect((await db().deal.findUniqueOrThrow({ where: { id: r.dealId } })).status).toBe("EXPIRED");
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).activeDealCount).toBe(0);
    expect(await expireDeals(later)).toBe(0); // idempotent
    // Renew dates snap to 11:59 PM Eastern, so a past day (not "a second ago", which is still today) is rejected.
    await expect(changeDealStatus(actor, r.dealId, "renew", { expiresAt: new Date(Date.now() - 2 * 86_400_000) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(changeDealStatus(actor, r.dealId, "renew", { expiresAt: null })).rejects.toMatchObject({ code: "VALIDATION" });
    const renewed = await changeDealStatus(actor, r.dealId, "renew", { expiresAt: new Date(Date.now() + 7 * 86_400_000) });
    expect(renewed.status).toBe("PUBLISHED");
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).activeDealCount).toBe(1);
  });

  it("duplicates into a draft and lists by tab with counts", async () => {
    const { actor } = await seller();
    const r = await saveDeal(actor, { data: form(), intent: "publish" });
    const copy = await duplicateDeal(actor, r.dealId);
    expect((await db().deal.findUniqueOrThrow({ where: { id: copy.dealId } })).status).toBe("DRAFT");
    const list = await listOwnDeals(actor.id, { tab: "drafts" });
    expect(list.items.map((i) => i.id)).toEqual([copy.dealId]);
    expect(list.counts).toMatchObject({ live: 1, drafts: 1, all: 2 });
  });
});

describe("moderation & notifications", () => {
  it("approve publishes, notifies, fans out to followers and graduates the channel", async () => {
    const mod = await createUser({ platformRole: "ADMIN" });
    const modActor = await actorFor(mod.id);
    const s = await seller("NEW");
    await db().platformSetting.upsert({ where: { key: "moderation.newChannelApprovalsRequired" }, create: { key: "moderation.newChannelApprovalsRequired", value: 2 }, update: { value: 2 } });
    const fan = await createUser();
    await db().follow.create({ data: { userId: fan.id, channelId: s.channel.id } });

    const d1 = await saveDeal(s.actor, { data: form(), intent: "publish" });
    const d2 = await saveDeal(s.actor, { data: form(), intent: "publish" });
    const q = await moderationQueue();
    expect(q.items.map((i) => i.card.id)).toEqual(expect.arrayContaining([d1.dealId, d2.dealId]));

    await expect(approveDeal(s.actor, d1.dealId)).rejects.toMatchObject({ code: "FORBIDDEN" }); // can't review own
    expect((await approveDeal(modActor, d1.dealId)).graduated).toBe(false);
    await expect(approveDeal(modActor, d1.dealId)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await approveDeal(modActor, d2.dealId)).graduated).toBe(true);
    expect((await db().channel.findUniqueOrThrow({ where: { id: s.channel.id } })).trustLevel).toBe("STANDARD");

    expect(await db().notification.count({ where: { userId: s.user.id, type: "DEAL_APPROVED" } })).toBe(2);
    expect(await db().notification.count({ where: { userId: fan.id, type: "NEW_DEAL_FROM_FOLLOWED" } })).toBe(2);
    // Fan-out is idempotent.
    expect(await fanOutNewDeal(d1.dealId)).toBe(0);

    // After graduation the next deal publishes straight away.
    expect((await saveDeal(s.actor, { data: form(), intent: "publish" })).status).toBe("PUBLISHED");
    await db().platformSetting.delete({ where: { key: "moderation.newChannelApprovalsRequired" } });
  });

  it("reject explains why and lets the seller fix and resubmit", async () => {
    const modActor = await actorFor((await createUser({ platformRole: "ADMIN" })).id);
    const s = await seller("NEW");
    const d = await saveDeal(s.actor, { data: form(), intent: "publish" });
    await rejectDeal(modActor, d.dealId, { reason: "MISLEADING_PRICE", message: "Your regular price looks inflated." });
    const row = await db().deal.findUniqueOrThrow({ where: { id: d.dealId } });
    expect(row.status).toBe("REJECTED");
    expect(row.rejectionReason).toContain("Your regular price looks inflated.");
    const n = await db().notification.findFirstOrThrow({ where: { userId: s.user.id, type: "DEAL_REJECTED" } });
    expect(n.href).toBe(`/business/deals/${d.dealId}/edit`);
    const again = await saveDeal(s.actor, { dealId: d.dealId, data: form({ originalPrice: "340" }), intent: "publish" }); // 12% off: above the 10% minimum
    expect(again.status).toBe("PENDING_REVIEW");
    expect((await db().deal.findUniqueOrThrow({ where: { id: d.dealId } })).rejectionReason).toBeNull();
  });

  it("reminds savers once before a deal ends", async () => {
    const s = await seller();
    const d = await saveDeal(s.actor, { data: form({ expiresAt: new Date(Date.now() + 10 * 3_600_000).toISOString() }), intent: "publish" });
    const saver = await createUser();
    await db().savedDeal.create({ data: { userId: saver.id, dealId: d.dealId } });
    expect(await savedDealReminders()).toBeGreaterThanOrEqual(1);
    await savedDealReminders();
    expect(await db().notification.count({ where: { userId: saver.id, type: "SAVED_DEAL_EXPIRING" } })).toBe(1);
  });

  it("pending and scheduled deals stay out of listings", async () => {
    const s = await seller();
    const future = await saveDeal(s.actor, { data: form({ startsAt: new Date(Date.now() + 86_400_000).toISOString() }), intent: "publish" });
    const ids = (await listDeals({}, { area: null })).items.map((i) => i.id);
    expect(ids).not.toContain(future.dealId);
  });
});

describe("minimum discount, percent-off offers and deal addresses", () => {
  const setMin = (value: number) => db().platformSetting.upsert({ where: { key: "deals.minDiscountPercent" }, create: { key: "deals.minDiscountPercent", value }, update: { value } });

  it("rejects publishing below the platform minimum, keeps drafts, and follows the owner's setting", async () => {
    const { actor } = await seller();
    await expect(saveDeal(actor, { data: form({ originalPrice: "100", dealPrice: "95" }), intent: "publish" })).rejects.toMatchObject({ code: "VALIDATION", fieldErrors: { dealPrice: [expect.stringMatching(/at least 10% off to be published/)] } });
    expect((await saveDeal(actor, { data: form({ originalPrice: "100", dealPrice: "95" }), intent: "draft" })).status).toBe("DRAFT");
    expect((await saveDeal(actor, { data: form({ originalPrice: "100", dealPrice: "90" }), intent: "publish" })).status).toBe("PUBLISHED");
    await setMin(30);
    await expect(saveDeal(actor, { data: form(), intent: "publish" })).rejects.toMatchObject({ code: "VALIDATION" }); // 25% off
    await setMin(0);
    expect((await saveDeal(actor, { data: form({ originalPrice: "100", dealPrice: "99" }), intent: "publish" })).status).toBe("PUBLISHED");
    await db().platformSetting.delete({ where: { key: "deals.minDiscountPercent" } });
  });

  it("stores percent-off offers as the advertised percentage", async () => {
    const { actor } = await seller();
    const r = await saveDeal(actor, { data: form({ offerKind: "PERCENT_OFF", percentOff: "25", originalPrice: "400", dealPrice: "299" }), intent: "publish" });
    const d = await db().deal.findUniqueOrThrow({ where: { id: r.dealId } });
    expect(Number(d.discountPercent)).toBe(25);
    expect(d.originalPrice).toBeNull();
    expect((await getEditableDeal(actor.id, r.dealId))?.form.percentOff).toBe("25");
    await expect(saveDeal(actor, { data: form({ offerKind: "PERCENT_OFF", percentOff: "5" }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { percentOff: [expect.stringMatching(/at least 10% off/)] } });
  });

  it("deal addresses come from the city list and must be in the channel's country", async () => {
    await loadCities(db(), fixtureRows(), false);
    const { actor } = await seller();
    const r = await saveDeal(actor, { data: form({ location: "custom", address: { line1: "", cityId: 4724129, city: "", region: "", postalCode: "", countryCode: "US" } }), intent: "publish" });
    const d = await db().deal.findUniqueOrThrow({ where: { id: r.dealId }, include: { address: true } });
    expect(d.address).toMatchObject({ city: "Round Rock", region: "TX", cityId: 4724129, countryCode: "US" });
    expect(Number(d.address?.latitude)).toBeCloseTo(30.508, 2);
    // Abu Dhabi for a US channel: wrong country, then a city that isn't in the stated country.
    await expect(saveDeal(actor, { data: form({ location: "custom", address: { line1: "", cityId: 292968, city: "", region: "", postalCode: "", countryCode: "AE" } }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { "address.countryCode": [expect.any(String)] } });
    await expect(saveDeal(actor, { data: form({ location: "custom", address: { line1: "", cityId: 292968, city: "", region: "", postalCode: "", countryCode: "US" } }), intent: "publish" })).rejects.toMatchObject({ fieldErrors: { "address.cityId": [expect.any(String)] } });
    await db().city.deleteMany();
  });
});
