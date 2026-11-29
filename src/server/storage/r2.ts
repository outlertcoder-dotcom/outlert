import "server-only";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { AssetPurpose } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { integrations, serverEnv } from "@/server/env";

/**
 * Cloudflare R2 through the S3 API.
 *   incoming bucket: private, browser uploads land here via presigned PUT (24h lifecycle rule)
 *   public bucket:   processed WebP variants, served from NEXT_PUBLIC_MEDIA_BASE_URL (custom domain + CDN)
 *   private bucket:  verification documents, read via short-lived presigned GET by admins only
 * Upload processing (magic bytes, sharp re-encode) lives in src/server/modules/media.
 */
let client: S3Client | undefined;

export function r2(): S3Client {
  if (!integrations().storage) {
    throw new AppError("SERVICE_UNAVAILABLE", "File storage is not configured.");
  }
  if (!client) {
    const env = serverEnv();
    client = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
    });
  }
  return client;
}

export const buckets = () => {
  const env = serverEnv();
  return { incoming: env.R2_BUCKET_INCOMING, public: env.R2_BUCKET_PUBLIC, private: env.R2_BUCKET_PRIVATE };
};

export const UPLOAD_LIMITS: Record<AssetPurpose, { maxBytes: number; types: readonly string[] }> = {
  DEAL_IMAGE: { maxBytes: 8 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif"] },
  CHANNEL_AVATAR: { maxBytes: 2 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp"] },
  CHANNEL_COVER: { maxBytes: 4 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp"] },
  USER_AVATAR: { maxBytes: 2 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp"] },
  VERIFICATION_DOC: { maxBytes: 10 * 1024 * 1024, types: ["application/pdf", "image/jpeg", "image/png"] },
};

/** Keys are always generated server-side; client filenames are discarded. */
export function incomingKey(assetId: string): string {
  return `incoming/${assetId}`;
}

export function publicVariantKey(
  purpose: AssetPurpose,
  assetId: string,
  variant: "thumb" | "card" | "full",
  now = new Date(),
) {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${purpose.toLowerCase()}/${yyyy}/${mm}/${assetId}/${variant}.webp`;
}

/** Presigned PUT with fixed Content-Type and Content-Length, so R2 rejects anything else. */
export async function presignUpload(opts: {
  purpose: AssetPurpose;
  contentType: string;
  contentLength: number;
}): Promise<{ assetKey: string; url: string; expiresIn: number }> {
  const limits = UPLOAD_LIMITS[opts.purpose];
  if (!limits.types.includes(opts.contentType)) throw new AppError("UNSUPPORTED_MEDIA");
  if (opts.contentLength <= 0 || opts.contentLength > limits.maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
  const assetKey = incomingKey(randomUUID());
  const expiresIn = 300;
  const url = await getSignedUrl(
    r2(),
    new PutObjectCommand({
      Bucket: buckets().incoming,
      Key: assetKey,
      ContentType: opts.contentType,
      ContentLength: opts.contentLength,
    }),
    { expiresIn, signableHeaders: new Set(["content-type", "content-length"]) },
  );
  return { assetKey, url, expiresIn };
}

export async function putPublicObject(key: string, body: Uint8Array, contentType: string) {
  await r2().send(
    new PutObjectCommand({
      Bucket: buckets().public,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
}

export async function putPrivateObject(key: string, body: Uint8Array, contentType: string) {
  await r2().send(new PutObjectCommand({ Bucket: buckets().private, Key: key, Body: body, ContentType: contentType, CacheControl: "private, no-store" }));
}

export async function getObjectBytes(bucket: string, key: string, maxBytes: number): Promise<Uint8Array> {
  const res = await r2()
    .send(new GetObjectCommand({ Bucket: bucket, Key: key }))
    .catch((e: unknown) => {
      // The browser's PUT never arrived (blocked by CORS, cancelled, expired URL).
      if ((e as { name?: string })?.name === "NoSuchKey") throw new AppError("NOT_FOUND", "The upload didn't arrive. Try again.");
      throw e;
    });
  if ((res.ContentLength ?? 0) > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
  const bytes = await res.Body?.transformToByteArray();
  if (!bytes) throw new AppError("NOT_FOUND");
  return bytes;
}

export async function deleteObject(bucket: string, key: string) {
  await r2().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function presignPrivateRead(key: string, expiresIn = 120): Promise<string> {
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: buckets().private, Key: key }), { expiresIn });
}

/** Used by /api/health: confirms credentials and bucket access without listing objects. */
export async function checkStorage(): Promise<"ok" | "not_configured" | "error"> {
  if (!integrations().storage) return "not_configured";
  try {
    await r2().send(new HeadBucketCommand({ Bucket: buckets().public }));
    return "ok";
  } catch {
    return "error";
  }
}

/** Public URL of a processed variant (R2 custom domain, or /media from the local dev driver). */
export function publicUrl(key: string): string {
  const base = process.env.NEXT_PUBLIC_MEDIA_BASE_URL || "/media";
  return `${base.replace(/\/$/, "")}/${key}`;
}
