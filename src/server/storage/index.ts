import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AssetPurpose } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { integrations, isProductionDeployment, serverEnv } from "@/server/env";
import * as r2 from "./r2";

/**
 * Storage façade. Production uses Cloudflare R2 (./r2.ts). Development and
 * previews without R2 credentials use a local-disk driver with the SAME
 * contract (signed, size- and type-locked PUT URL), so the upload flow is
 * exercised end to end everywhere. The local driver refuses to run in production
 * and on Vercel (read-only filesystem, many short-lived instances): there,
 * missing R2 credentials mean uploads are unavailable (503), never silently broken.
 */
export type SignedUpload = { storageKey: string; url: string; method: "PUT"; headers: Record<string, string>; expiresIn: number };

export const UPLOADS_UNAVAILABLE = "Image uploads are temporarily unavailable.";

export function storageDriver(): "r2" | "local" {
  if (integrations().storage) return "r2";
  if (isProductionDeployment() || process.env.VERCEL) throw new AppError("SERVICE_UNAVAILABLE", UPLOADS_UNAVAILABLE);
  return "local";
}

export const UPLOAD_LIMITS = r2.UPLOAD_LIMITS;

export async function signUpload(opts: { purpose: AssetPurpose; contentType: string; contentLength: number }): Promise<SignedUpload> {
  const limits = UPLOAD_LIMITS[opts.purpose];
  const doc = opts.purpose === "VERIFICATION_DOC";
  if (!limits.types.includes(opts.contentType)) throw new AppError("UNSUPPORTED_MEDIA", doc ? "Use a PDF, JPG or PNG file." : "Use a JPG, PNG or WebP image.");
  if (opts.contentLength <= 0 || opts.contentLength > limits.maxBytes) {
    throw new AppError("PAYLOAD_TOO_LARGE", `That file is over ${Math.round(limits.maxBytes / 1024 / 1024)} MB.`);
  }
  const headers = { "content-type": opts.contentType };
  if (storageDriver() === "r2") {
    const { assetKey, url, expiresIn } = await r2.presignUpload(opts);
    return { storageKey: assetKey, url, method: "PUT", headers, expiresIn };
  }
  const storageKey = r2.incomingKey(randomUUID());
  const exp = Math.floor(Date.now() / 1000) + 300;
  const sig = localSignature(storageKey, opts.contentType, opts.contentLength, exp);
  const q = new URLSearchParams({ key: storageKey, type: opts.contentType, len: String(opts.contentLength), exp: String(exp), sig });
  return { storageKey, url: `/api/uploads/local?${q}`, method: "PUT", headers, expiresIn: 300 };
}

export async function readIncoming(storageKey: string, maxBytes: number): Promise<Uint8Array> {
  if (storageDriver() === "r2") return r2.getObjectBytes(r2.buckets().incoming, storageKey, maxBytes);
  const file = localPath(storageKey);
  const info = await stat(file).catch(() => null);
  if (!info) throw new AppError("NOT_FOUND", "The upload didn't arrive. Try again.");
  if (info.size > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
  return new Uint8Array(await readFile(file));
}

export async function deleteIncoming(storageKey: string) {
  if (storageDriver() === "r2") return r2.deleteObject(r2.buckets().incoming, storageKey);
  await rm(localPath(storageKey), { force: true });
}

export async function putPublic(key: string, body: Uint8Array, contentType: string) {
  if (storageDriver() === "r2") return r2.putPublicObject(key, body, contentType);
  const file = localPath(`public/${key}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

/** Reads a public variant back (share images). */
export async function readPublic(key: string, maxBytes = 4 * 1024 * 1024): Promise<Uint8Array> {
  if (storageDriver() === "r2") return r2.getObjectBytes(r2.buckets().public, key, maxBytes);
  return new Uint8Array(await readFile(localPath(`public/${key}`)));
}

export async function deletePublic(key: string) {
  if (storageDriver() === "r2") return r2.deleteObject(r2.buckets().public, key);
  await rm(localPath(`public/${key}`), { force: true });
}

/* ---------- private documents (verification) ---------- */

export async function putPrivate(key: string, body: Uint8Array, contentType: string) {
  if (storageDriver() === "r2") return r2.putPrivateObject(key, body, contentType);
  const file = localPath(`private/${key}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

export async function readPrivate(key: string, maxBytes = 12 * 1024 * 1024): Promise<Uint8Array> {
  if (storageDriver() === "r2") return r2.getObjectBytes(r2.buckets().private, key, maxBytes);
  return new Uint8Array(await readFile(localPath(`private/${key}`)));
}

export async function deletePrivate(key: string) {
  if (storageDriver() === "r2") return r2.deleteObject(r2.buckets().private, key);
  await rm(localPath(`private/${key}`), { force: true });
}

export { publicVariantKey } from "./r2";

/* ---------- local driver internals ---------- */

const KEY_RE = /^[a-z0-9_]+(?:\/[a-z0-9_.-]+)+$/;

export function localPath(key: string): string {
  if (!KEY_RE.test(key) || key.includes("..")) throw new AppError("VALIDATION", "Bad storage key");
  const root = path.resolve(serverEnv().STORAGE_LOCAL_DIR);
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new AppError("VALIDATION", "Bad storage key");
  return full;
}

function localSignature(key: string, type: string, len: number, exp: number) {
  return createHmac("sha256", serverEnv().BETTER_AUTH_SECRET).update(`upload:${key}:${type}:${len}:${exp}`).digest("base64url");
}

/** Verifies a local signed-PUT URL (same guarantees as an R2 presigned URL). */
export function verifyLocalUpload(params: URLSearchParams, contentType: string | null, contentLength: number): string {
  const key = params.get("key") ?? "";
  const type = params.get("type") ?? "";
  const len = Number(params.get("len"));
  const exp = Number(params.get("exp"));
  const sig = Buffer.from(params.get("sig") ?? "");
  const want = Buffer.from(localSignature(key, type, len, exp));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) throw new AppError("FORBIDDEN", "Invalid upload signature");
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) throw new AppError("FORBIDDEN", "Upload URL expired");
  if (contentType !== type) throw new AppError("UNSUPPORTED_MEDIA");
  if (contentLength !== len) throw new AppError("VALIDATION", "Content-Length mismatch");
  if (!key.startsWith("incoming/")) throw new AppError("FORBIDDEN");
  return key;
}

export async function writeLocalIncoming(key: string, body: Uint8Array) {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body, { flag: "wx" }); // never overwrite
}
