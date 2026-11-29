import { beforeAll, describe, expect, it, vi } from "vitest";

const tmp = vi.hoisted(() => {
  const dir = `/tmp/outlert-storage-${process.pid}`;
  process.env.STORAGE_LOCAL_DIR = dir;
  return dir;
});
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined, refresh: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0 Chrome/130" }), cookies: async () => ({ get: () => undefined }) }));

import { readFile, stat } from "node:fs/promises";
import sharp from "sharp";
import { changeHandle, followersPage, getEditableChannel, setChannelImage, setupChecklist, updateChannelContact, updateChannelLocation } from "@/server/modules/channels/manage";
import { getPublicChannel, isRedirect, listChannels, setFollow } from "@/server/modules/channels/public";
import { checkHandle } from "@/server/modules/channels/service";
import { sniffImageType } from "@/server/modules/media/image";
import { completeUpload, createUpload } from "@/server/modules/media/service";
import { localPath, verifyLocalUpload, writeLocalIncoming } from "@/server/storage";
import { channelContactSchema } from "@/lib/validation/channel";
import { loadFixture } from "../../scripts/import-postal-codes";
import { actorFor, createUser, db, resetDatabase } from "./helpers";

let seq = 0;
async function ownerWithChannel(opts: { handle?: string; showAddress?: boolean; line1?: string } = {}) {
  const user = await createUser();
  const address = await db().address.create({ data: { city: "Austin", region: "TX", countryCode: "US", postalCode: "78701", line1: opts.line1 ?? null, latitude: 30.271234, longitude: -97.742345 } });
  const channel = await db().channel.create({ data: { ownerId: user.id, handle: opts.handle ?? `chan_${++seq}_${process.pid % 1000}`, name: `Shop ${seq}`, addressId: address.id, showAddress: opts.showAddress ?? false } });
  return { user, actor: await actorFor(user.id), channel };
}

async function uploadImage(actor: Awaited<ReturnType<typeof actorFor>>, purpose: "CHANNEL_AVATAR" | "CHANNEL_COVER", bytes: Uint8Array, type = "image/png") {
  const { assetId, upload } = await createUpload(actor, { purpose, contentType: type, contentLength: bytes.length });
  const params = new URL(upload.url, "http://x").searchParams;
  const key = verifyLocalUpload(params, type, bytes.length);
  await writeLocalIncoming(key, bytes);
  return { assetId, key };
}

beforeAll(async () => {
  await resetDatabase();
  await loadFixture(db());
});

describe("media pipeline (local driver)", () => {
  it("sniffs real image types from bytes", async () => {
    expect(sniffImageType(new Uint8Array(await sharp({ create: { width: 2, height: 2, channels: 3, background: "#f00" } }).png().toBuffer()))).toBe("image/png");
    expect(sniffImageType(new Uint8Array(await sharp({ create: { width: 2, height: 2, channels: 3, background: "#f00" } }).jpeg().toBuffer()))).toBe("image/jpeg");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
  });

  it("requires a channel, signs locked URLs, and rejects tampering", async () => {
    const member = await actorFor((await createUser()).id);
    await expect(createUpload(member, { purpose: "CHANNEL_AVATAR", contentType: "image/png", contentLength: 1000 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { actor } = await ownerWithChannel();
    await expect(createUpload(actor, { purpose: "CHANNEL_AVATAR", contentType: "image/gif", contentLength: 1000 })).rejects.toMatchObject({ code: "UNSUPPORTED_MEDIA" });
    await expect(createUpload(actor, { purpose: "CHANNEL_AVATAR", contentType: "image/png", contentLength: 3 * 1024 * 1024 })).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    const { upload } = await createUpload(actor, { purpose: "CHANNEL_AVATAR", contentType: "image/png", contentLength: 1000 });
    const p = new URL(upload.url, "http://x").searchParams;
    expect(() => verifyLocalUpload(p, "image/jpeg", 1000)).toThrow();
    expect(() => verifyLocalUpload(p, "image/png", 999)).toThrow();
    const forged = new URLSearchParams(p);
    forged.set("len", "2000000");
    expect(() => verifyLocalUpload(forged, "image/png", 2000000)).toThrow();
    expect(() => localPath("../../etc/passwd")).toThrow();
  });

  it("re-encodes to WebP variants and strips metadata (EXIF/GPS)", async () => {
    const { actor } = await ownerWithChannel();
    const withExif = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3366cc" } })
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret-owner", ImageDescription: "home address 12 Elm St" } })
      .toBuffer();
    const { assetId, key } = await uploadImage(actor, "CHANNEL_AVATAR", new Uint8Array(withExif), "image/jpeg");
    const result = await completeUpload(actor, assetId);
    expect(Object.keys(result.urls).sort()).toEqual(["card", "full", "thumb"]);
    const asset = await db().mediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset).toMatchObject({ status: "READY", mimeType: "image/webp", width: 800, height: 600 });
    const card = await readFile(localPath(`public/${(asset.variants as Record<string, string>).card}`));
    const meta = await sharp(card).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(meta.exif).toBeUndefined();
    expect(card.toString("latin1")).not.toContain("secret-owner");
    // Incoming original is deleted.
    await expect(stat(localPath(key))).rejects.toThrow();
    // Completing twice is idempotent.
    expect((await completeUpload(actor, assetId)).assetId).toBe(assetId);
  });

  it("rejects non-images and too-small images, and marks them REJECTED", async () => {
    const { actor } = await ownerWithChannel();
    const fake = await uploadImage(actor, "CHANNEL_AVATAR", new TextEncoder().encode("<html><script>alert(1)</script></html>".padEnd(500, " ")));
    await expect(completeUpload(actor, fake.assetId)).rejects.toMatchObject({ code: "UNSUPPORTED_MEDIA" });
    expect((await db().mediaAsset.findUniqueOrThrow({ where: { id: fake.assetId } })).status).toBe("REJECTED");
    const small = await uploadImage(actor, "CHANNEL_COVER", new Uint8Array(await sharp({ create: { width: 300, height: 100, channels: 3, background: "#000" } }).png().toBuffer()));
    await expect(completeUpload(actor, small.assetId)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("another user can't complete or attach my upload", async () => {
    const a = await ownerWithChannel();
    const b = await ownerWithChannel();
    const png = new Uint8Array(await sharp({ create: { width: 300, height: 300, channels: 3, background: "#0a0" } }).png().toBuffer());
    const { assetId } = await uploadImage(a.actor, "CHANNEL_AVATAR", png);
    await expect(completeUpload(b.actor, assetId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await completeUpload(a.actor, assetId);
    await expect(setChannelImage(b.actor, b.channel.id, "avatar", assetId)).rejects.toMatchObject({ code: "VALIDATION" });
    // Purpose must match too: an avatar can't be used as a cover.
    await expect(setChannelImage(a.actor, a.channel.id, "cover", assetId)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("attaching a new avatar releases the old one", async () => {
    const { actor, channel } = await ownerWithChannel();
    const mk = async (c: string) => {
      const { assetId } = await uploadImage(actor, "CHANNEL_AVATAR", new Uint8Array(await sharp({ create: { width: 300, height: 300, channels: 3, background: c } }).png().toBuffer()));
      await completeUpload(actor, assetId);
      return assetId;
    };
    const first = await mk("#111");
    await setChannelImage(actor, channel.id, "avatar", first);
    const second = await mk("#222");
    const { url } = await setChannelImage(actor, channel.id, "avatar", second);
    expect(url).toContain(second);
    expect((await db().mediaAsset.findUniqueOrThrow({ where: { id: first } })).status).toBe("DELETED");
    expect((await db().mediaAsset.findUniqueOrThrow({ where: { id: second } })).status).toBe("ATTACHED");
    await setChannelImage(actor, channel.id, "avatar", null);
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).avatarKey).toBeNull();
  });
});

describe("channel settings", () => {
  it("normalizes and validates contact links", () => {
    const ok = channelContactSchema.parse({ websiteUrl: "shop.example.com/", publicEmail: "Hello@Shop.Example.com", phone: "(512) 555-0100", whatsapp: "", social: { instagram: "instagram.com/shop", facebook: "", x: "", tiktok: "", youtube: "", linkedin: "" } });
    expect(ok).toMatchObject({ websiteUrl: "https://shop.example.com/", publicEmail: "hello@shop.example.com", phone: "+15125550100", whatsapp: null });
    expect(ok.social.instagram).toBe("https://instagram.com/shop");
    const bad = channelContactSchema.safeParse({ websiteUrl: "javascript:alert(1)", publicEmail: "x", phone: "1", whatsapp: "", social: { instagram: "https://evil.example/instagram.com", facebook: "", x: "", tiktok: "", youtube: "", linkedin: "" } });
    expect(bad.success).toBe(false);
    expect(Object.keys(bad.error?.flatten().fieldErrors ?? {}).sort()).toEqual(["phone", "publicEmail", "social", "websiteUrl"]);
    expect(channelContactSchema.safeParse({ websiteUrl: "http://127.0.0.1/admin", publicEmail: "", phone: "", whatsapp: "", social: {} }).success).toBe(false);
  });

  it("updates contact + location with audit, and geocodes the ZIP", async () => {
    const { actor, channel } = await ownerWithChannel();
    await updateChannelContact(actor, channel.id, channelContactSchema.parse({ websiteUrl: "shop.example.com", publicEmail: "", phone: "+15125550100", whatsapp: "", social: { instagram: "", facebook: "", x: "", tiktok: "", youtube: "", linkedin: "" } }));
    const r = await updateChannelLocation(actor, channel.id, { line1: "500 Main St", cityId: null, city: "Austin", region: "TX", postalCode: "78704", countryCode: "US", latitude: null, longitude: null, showAddress: true });
    expect(r.geocoded).toBe(true);
    const c = await getEditableChannel(actor.id);
    expect(c).toMatchObject({ websiteUrl: "https://shop.example.com/", phoneE164: "+15125550100", showAddress: true, address: { line1: "500 Main St", postalCode: "78704" } });
    expect(Number(c?.address?.latitude)).toBeCloseTo(30.24, 1);
    expect(await db().auditLog.count({ where: { entityId: channel.id, action: { in: ["channel.update_contact", "channel.update_location"] } } })).toBe(2);
    expect(setupChecklist(c!).items.find((i) => i.id === "location")?.done).toBe(true);
  });

  it("only the owner can change a channel, and not while suspended", async () => {
    const a = await ownerWithChannel();
    const b = await ownerWithChannel();
    await expect(updateChannelLocation(b.actor, a.channel.id, { line1: "", cityId: null, city: "X", region: "", postalCode: "", countryCode: "US", latitude: null, longitude: null, showAddress: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await db().channel.update({ where: { id: a.channel.id }, data: { status: "SUSPENDED" } });
    await expect(changeHandle(a.actor, a.channel.id, "brand_new_name")).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
  });

  it("handle change: alias redirects, stays reserved, cooldown applies, owner can reclaim later", async () => {
    const { actor, channel } = await ownerWithChannel({ handle: "old_handle_1" });
    const t0 = new Date("2026-11-01T00:00:00Z");
    await changeHandle(actor, channel.id, "New_Handle_1", t0);
    expect(await checkHandle("old_handle_1")).toMatchObject({ available: false, reason: "TAKEN" });
    const viaOld = await getPublicChannel("old_handle_1");
    expect(isRedirect(viaOld) && viaOld.redirectTo).toBe("new_handle_1");
    await expect(changeHandle(actor, channel.id, "third_handle", new Date(t0.getTime() + 5 * 86_400_000))).rejects.toMatchObject({ code: "CONFLICT" });
    // Someone else can't take the retired handle.
    const other = await ownerWithChannel();
    await expect(changeHandle(other.actor, other.channel.id, "old_handle_1")).rejects.toMatchObject({ code: "CONFLICT" });
    // The owner can go back after the cooldown.
    await changeHandle(actor, channel.id, "old_handle_1", new Date(t0.getTime() + 31 * 86_400_000));
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).handle).toBe("old_handle_1");
    expect(await db().channelHandleAlias.findMany({ where: { channelId: channel.id }, select: { handle: true } })).toEqual([{ handle: "new_handle_1" }]);
  });
});

describe("public channels", () => {
  it("hides the street address of private sellers and blurs coordinates", async () => {
    const { channel } = await ownerWithChannel({ line1: "12 Home St", showAddress: false });
    const pub = await getPublicChannel(channel.handle);
    if (!pub || isRedirect(pub)) throw new Error("expected channel");
    expect(pub.location).toMatchObject({ city: "Austin", line1: null, postalCode: null });
    expect(pub.coords).toEqual({ lat: 30.27, lng: -97.74 });
    expect(JSON.stringify(pub)).not.toContain("Home St");
    expect(pub.hasContact).toBe(false);
  });

  it("suspended and deleted channels are not public", async () => {
    const { channel } = await ownerWithChannel();
    await db().channel.update({ where: { id: channel.id }, data: { status: "SUSPENDED" } });
    expect(await getPublicChannel(channel.handle)).toBeNull();
    expect(await getPublicChannel("../../etc")).toBeNull();
  });

  it("follow is idempotent, notifies the owner once, and can't target your own channel", async () => {
    const { user: owner, channel } = await ownerWithChannel();
    const fan = await createUser({ name: "Fiona Fan" });
    await setFollow(fan.id, channel.id, true);
    await setFollow(fan.id, channel.id, true);
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).followerCount).toBe(1);
    await setFollow(fan.id, channel.id, false);
    await Promise.all([setFollow(fan.id, channel.id, false), setFollow(fan.id, channel.id, false)]);
    expect((await db().channel.findUniqueOrThrow({ where: { id: channel.id } })).followerCount).toBe(0);
    await setFollow(fan.id, channel.id, true);
    expect(await db().notification.count({ where: { userId: owner.id, type: "NEW_FOLLOWER" } })).toBe(1);
    await expect(setFollow(owner.id, channel.id, true)).rejects.toMatchObject({ code: "VALIDATION" });

    const page = await followersPage(channel.id);
    expect(page.items).toEqual([{ name: "Fiona Fan", image: null, followedAt: expect.any(String) }]);
    expect(JSON.stringify(page)).not.toContain(fan.email);
  });

  it("directory: nearest first within the radius", async () => {
    const near = await ownerWithChannel();
    const farUser = await createUser();
    const farAddr = await db().address.create({ data: { city: "Seattle", region: "WA", countryCode: "US", latitude: 47.6, longitude: -122.3 } });
    await db().channel.create({ data: { ownerId: farUser.id, handle: `far_${seq++}`, name: "Far Shop", addressId: farAddr.id } });
    const r = await listChannels({ sort: "near" }, { area: { center: { lat: 30.27, lng: -97.74 }, radiusMiles: 50 } });
    expect(r.items.map((c) => c.handle)).toContain(near.channel.handle);
    expect(r.items.find((c) => c.name === "Far Shop")).toBeUndefined();
    expect(r.items.every((c, i, arr) => i === 0 || (arr[i - 1]!.distanceMiles ?? 0) <= (c.distanceMiles ?? 0))).toBe(true);
    const all = await listChannels({ sort: "popular", q: "far shop" }, { area: null });
    expect(all.items.map((c) => c.name)).toEqual(["Far Shop"]);
  });
});

void tmp;
