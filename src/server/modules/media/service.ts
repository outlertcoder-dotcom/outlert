import "server-only";
import sharp from "sharp";
import type { AssetPurpose } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/server/auth/permissions";
import { db } from "@/server/db/client";
import { deleteIncoming, deletePublic, publicVariantKey, putPublic, deletePrivate, putPrivate, readIncoming, signUpload, UPLOAD_LIMITS } from "@/server/storage";
import { publicUrl } from "@/server/storage/r2";
import { type IMAGE_SPECS, processImage } from "./image";

/*
 * Upload flow (same for R2 and the local dev driver):
 *   1. POST /api/uploads/sign     → MediaAsset(PENDING) + a signed PUT URL locked to type and size
 *   2. browser PUTs the file straight to storage (never through our servers on R2)
 *   3. POST /api/uploads/:id/complete → sniff + re-encode to WebP variants → READY
 *   4. a feature attaches the READY asset (e.g. channel avatar) → ATTACHED
 * PENDING/READY assets that are never attached are removed by the prune-uploads cron.
 */
export type ImagePurpose = keyof typeof IMAGE_SPECS;
export type Variants = Partial<Record<"thumb" | "card" | "full", string>>;

async function assertCanUpload(actor: Actor, purpose: AssetPurpose) {
  if (purpose === "CHANNEL_AVATAR" || purpose === "CHANNEL_COVER" || purpose === "DEAL_IMAGE" || purpose === "VERIFICATION_DOC") {
    const owns = await db.channel.count({ where: { ownerId: actor.id, deletedAt: null, status: "ACTIVE" } });
    if (!owns) throw new AppError("FORBIDDEN", "Create a channel first.");
  }
  // Abuse brake: at most 20 un-attached uploads waiting per user.
  const waiting = await db.mediaAsset.count({ where: { ownerId: actor.id, status: { in: ["PENDING", "READY"] } } });
  if (waiting >= 20) throw new AppError("RATE_LIMITED", "Too many unfinished uploads. Finish or wait a few minutes.");
}

export async function createUpload(actor: Actor, input: { purpose: AssetPurpose; contentType: string; contentLength: number }) {
  await assertCanUpload(actor, input.purpose);
  const signed = await signUpload(input);
  const asset = await db.mediaAsset.create({
    data: { ownerId: actor.id, purpose: input.purpose, storageKey: signed.storageKey, status: "PENDING", bytes: input.contentLength },
    select: { id: true },
  });
  return { assetId: asset.id, upload: { url: signed.url, method: signed.method, headers: signed.headers }, expiresIn: signed.expiresIn };
}

export async function completeUpload(actor: Actor, assetId: string) {
  // Claim atomically so a double "complete" can't process twice.
  const claimed = await db.mediaAsset.updateMany({ where: { id: assetId, ownerId: actor.id, status: "PENDING" }, data: { status: "READY" } });
  const asset = await db.mediaAsset.findFirst({ where: { id: assetId, ownerId: actor.id }, select: { id: true, purpose: true, storageKey: true, status: true, variants: true, width: true, height: true } });
  if (!asset) throw new AppError("NOT_FOUND");
  if (claimed.count === 0) {
    if (asset.status === "READY" && asset.variants) return toResult(asset.id, asset.variants as Variants, asset.width, asset.height);
    throw new AppError("CONFLICT", "This upload can't be completed.");
  }
  try {
    if (asset.purpose === "VERIFICATION_DOC") return await completeDocument(asset.id, asset.storageKey);
    const bytes = await readIncoming(asset.storageKey, UPLOAD_LIMITS[asset.purpose].maxBytes);
    const out = await processImage(asset.purpose, bytes);
    const variants: Variants = {};
    for (const v of out.variants) {
      const key = publicVariantKey(asset.purpose, asset.id, v.name);
      await putPublic(key, v.bytes, "image/webp");
      variants[v.name] = key;
    }
    await db.mediaAsset.update({ where: { id: asset.id }, data: { variants, width: out.width, height: out.height, mimeType: "image/webp", bytes: bytes.length } });
    await deleteIncoming(asset.storageKey).catch(() => undefined);
    return toResult(asset.id, variants, out.width, out.height);
  } catch (e) {
    await db.mediaAsset.update({ where: { id: asset.id }, data: { status: "REJECTED" } });
    await deleteIncoming(asset.storageKey).catch(() => undefined);
    throw e;
  }
}

/**
 * Verification documents never become public. PDFs are kept as uploaded (after a
 * signature check); photos are re-encoded so camera metadata (GPS) is stripped.
 * They move to private storage under a server-generated key.
 */
async function completeDocument(assetId: string, incoming: string) {
  const bytes = await readIncoming(incoming, UPLOAD_LIMITS.VERIFICATION_DOC.maxBytes);
  const head = Buffer.from(bytes.slice(0, 8));
  let body: Uint8Array;
  let mime: string;
  let ext: string;
  if (head.subarray(0, 5).toString("latin1") === "%PDF-") {
    body = bytes;
    mime = "application/pdf";
    ext = "pdf";
  } else if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    body = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().jpeg({ quality: 88 }).toBuffer();
    mime = "image/jpeg";
    ext = "jpg";
  } else if (head.toString("hex") === "89504e470d0a1a0a") {
    body = await sharp(bytes, { limitInputPixels: 40_000_000 }).png().toBuffer();
    mime = "image/png";
    ext = "png";
  } else {
    throw new AppError("UNSUPPORTED_MEDIA", "Use a PDF, JPG or PNG file.");
  }
  const key = `verification/${assetId}.${ext}`;
  await putPrivate(key, body, mime);
  await db.mediaAsset.update({ where: { id: assetId }, data: { storageKey: key, mimeType: mime, bytes: body.length } });
  await deleteIncoming(incoming).catch(() => undefined);
  return { assetId, width: null, height: null, urls: {} as Partial<Record<keyof Variants, string>>, mimeType: mime };
}

function toResult(assetId: string, variants: Variants, width: number | null, height: number | null) {
  return {
    assetId,
    width,
    height,
    urls: Object.fromEntries(Object.entries(variants).map(([k, key]) => [k, publicUrl(key as string)])) as Partial<Record<keyof Variants, string>>,
  };
}

/** Takes ownership of a READY asset for a feature. Returns its variant keys. */
export async function claimAsset(ownerId: string, assetId: string, purpose: AssetPurpose, tx: Pick<typeof db, "mediaAsset"> = db): Promise<Variants> {
  const { count } = await tx.mediaAsset.updateMany({ where: { id: assetId, ownerId, purpose, status: "READY" }, data: { status: "ATTACHED", attachedAt: new Date() } });
  if (count === 0) throw new AppError("VALIDATION", "That image isn't ready. Upload it again.");
  const asset = await tx.mediaAsset.findUniqueOrThrow({ where: { id: assetId }, select: { variants: true } });
  return (asset.variants ?? {}) as Variants;
}

/** Marks the asset that owns `variantKey` as deleted and removes its files. Best effort. */
export async function releaseByVariantKey(variantKey: string | null | undefined) {
  if (!variantKey) return;
  const id = variantKey.split("/")[3];
  if (!id) return;
  const asset = await db.mediaAsset.findUnique({ where: { id }, select: { id: true, variants: true } });
  if (!asset) return;
  await db.mediaAsset.update({ where: { id }, data: { status: "DELETED" } });
  for (const key of Object.values((asset.variants ?? {}) as Variants)) if (key) await deletePublic(key).catch(() => undefined);
}

/** Cron: drop uploads that were never finished or never used (older than 24 h). */
export async function pruneUploads(now = new Date()) {
  const stale = await db.mediaAsset.findMany({
    where: { status: { in: ["PENDING", "READY", "REJECTED"] }, createdAt: { lt: new Date(now.getTime() - 86_400_000) } },
    select: { id: true, storageKey: true, variants: true, purpose: true },
    take: 500,
  });
  for (const a of stale) {
    if (a.storageKey.startsWith("verification/")) await deletePrivate(a.storageKey).catch(() => undefined);
    else await deleteIncoming(a.storageKey).catch(() => undefined);
    for (const key of Object.values((a.variants ?? {}) as Variants)) if (key) await deletePublic(key).catch(() => undefined);
    await db.mediaAsset.update({ where: { id: a.id }, data: { status: "DELETED" } });
  }
  return stale.length;
}

/** Deletes an asset's files and marks it DELETED (e.g. a photo removed from a deal). Best effort. */
export async function releaseAsset(assetId: string) {
  const asset = await db.mediaAsset.findUnique({ where: { id: assetId }, select: { id: true, variants: true, dealImages: { select: { dealId: true } } } });
  if (!asset || asset.dealImages.length > 0) return; // still in use somewhere
  await db.mediaAsset.update({ where: { id: assetId }, data: { status: "DELETED" } });
  for (const key of Object.values((asset.variants ?? {}) as Variants)) if (key) await deletePublic(key).catch(() => undefined);
}
