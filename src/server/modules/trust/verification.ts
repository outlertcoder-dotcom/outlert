import "server-only";
import { AppError } from "@/lib/errors";
import { hasPermission, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { decryptField, encryptField, maskTail } from "@/server/crypto";
import { db } from "@/server/db/client";
import { invalidateDeal } from "@/server/modules/deals/manage";
import { notify } from "@/server/modules/notifications/service";
import { deletePrivate, readPrivate } from "@/server/storage";

/*
 * Business verification requests (Phase 9). A business channel submits its legal
 * name, an optional registration number (encrypted at rest) and 1–3 documents
 * (private storage). Staff with VERIFICATIONS_DECIDE approve or reject. Documents
 * are deleted 90 days after a decision; the decision itself is kept.
 */

export const MAX_DOCS = 3;
const DOC_RETENTION_DAYS = 90;

export async function verificationState(channelId: string) {
  const [channel, last] = await Promise.all([
    db.channel.findUniqueOrThrow({ where: { id: channelId }, select: { kind: true, status: true, verificationStatus: true, verifiedAt: true } }),
    db.businessVerification.findFirst({ where: { channelId }, orderBy: { submittedAt: "desc" }, select: { id: true, status: true, legalName: true, reviewerNote: true, submittedAt: true, decidedAt: true, documentKeys: true } }),
  ]);
  return { channel, last: last ? { ...last, documents: last.documentKeys.length, documentKeys: undefined } : null };
}

export async function submitVerification(actor: Actor, channelId: string, input: { legalName: string; registrationNumber?: string; documentIds: string[] }, now = new Date()) {
  const channel = await db.channel.findFirst({ where: { id: channelId, ownerId: actor.id, deletedAt: null }, select: { id: true, kind: true, status: true, verificationStatus: true } });
  if (!channel) throw new AppError("NOT_FOUND");
  if (channel.status !== "ACTIVE") throw new AppError("ACCOUNT_SUSPENDED", "This channel is suspended.");
  if (channel.kind !== "BUSINESS") throw new AppError("CONFLICT", "Verification is for business channels. Switch your channel to a business in settings first.");
  if (channel.verificationStatus === "VERIFIED") throw new AppError("CONFLICT", "Your channel is already verified.");
  if (channel.verificationStatus === "PENDING") throw new AppError("CONFLICT", "Your request is already being reviewed.");
  const legalName = input.legalName.trim().replace(/\s+/g, " ");
  if (legalName.length < 2 || legalName.length > 160) throw new AppError("VALIDATION", "Enter the business's legal name.", { fieldErrors: { legalName: ["Enter the business's legal name."] } });
  const reg = input.registrationNumber?.trim().slice(0, 60) || null;
  const ids = [...new Set(input.documentIds)];
  if (ids.length < 1 || ids.length > MAX_DOCS) throw new AppError("VALIDATION", `Add 1 to ${MAX_DOCS} documents.`, { fieldErrors: { documents: [`Add 1 to ${MAX_DOCS} documents.`] } });

  const req = await db.$transaction(async (tx) => {
    const assets = await tx.mediaAsset.findMany({ where: { id: { in: ids }, ownerId: actor.id, purpose: "VERIFICATION_DOC", status: "READY" }, select: { id: true, storageKey: true } });
    if (assets.length !== ids.length) throw new AppError("VALIDATION", "One of the documents didn't finish uploading. Remove it and try again.", { fieldErrors: { documents: ["One of the documents didn't finish uploading."] } });
    await tx.mediaAsset.updateMany({ where: { id: { in: ids } }, data: { status: "ATTACHED", attachedAt: now } });
    const r = await tx.businessVerification.create({ data: { channelId: channel.id, submittedById: actor.id, legalName, registrationNumber: reg ? encryptField(reg) : null, documentKeys: assets.map((a) => a.storageKey), status: "PENDING", submittedAt: now } });
    await tx.channel.update({ where: { id: channel.id }, data: { verificationStatus: "PENDING" } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "verification.submit", entityType: "Channel", entityId: channel.id, after: { requestId: r.id, documents: assets.length } }, tx);
    return r;
  });
  return { id: req.id };
}

export async function verificationQueue(status: "PENDING" | "VERIFIED" | "REJECTED" = "PENDING") {
  const rows = await db.businessVerification.findMany({
    where: { status },
    orderBy: { submittedAt: status === "PENDING" ? "asc" : "desc" },
    take: 50,
    select: { id: true, legalName: true, registrationNumber: true, documentKeys: true, status: true, submittedAt: true, decidedAt: true, reviewerNote: true, reviewer: { select: { name: true } }, channel: { select: { id: true, handle: true, name: true, websiteUrl: true, publicEmail: true, phoneE164: true, createdAt: true, followerCount: true, owner: { select: { id: true, name: true, email: true } }, address: { select: { line1: true, city: true, region: true, postalCode: true, countryCode: true } } } } },
  });
  return rows.map((r) => ({ ...r, registrationNumber: r.registrationNumber ? maskTail(safeDecrypt(r.registrationNumber)) : null, documents: r.documentKeys.map((k, i) => ({ index: i, type: k.endsWith(".pdf") ? "PDF" : "Image" })), documentKeys: undefined }));
}

function safeDecrypt(v: string) {
  try {
    return decryptField(v);
  } catch {
    return "(unreadable)";
  }
}

/** Full registration number for the reviewer. Every view is audited. */
export async function revealRegistration(actor: Actor, requestId: string) {
  if (!hasPermission(actor, "VERIFICATIONS_DECIDE")) throw new AppError("FORBIDDEN");
  const r = await db.businessVerification.findUnique({ where: { id: requestId }, select: { registrationNumber: true, channelId: true } });
  if (!r) throw new AppError("NOT_FOUND");
  await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "verification.view_registration", entityType: "BusinessVerification", entityId: requestId });
  return r.registrationNumber ? safeDecrypt(r.registrationNumber) : null;
}

/** Streams a document to a reviewer (never cached, audited). */
export async function readDocument(actor: Actor, requestId: string, index: number) {
  if (!hasPermission(actor, "VERIFICATIONS_DECIDE")) throw new AppError("FORBIDDEN");
  const r = await db.businessVerification.findUnique({ where: { id: requestId }, select: { documentKeys: true } });
  const key = r?.documentKeys[index];
  if (!key) throw new AppError("NOT_FOUND");
  await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "verification.view_document", entityType: "BusinessVerification", entityId: requestId, after: { index } });
  const mime = key.endsWith(".pdf") ? "application/pdf" : key.endsWith(".png") ? "image/png" : "image/jpeg";
  return { bytes: await readPrivate(key), mime, filename: `verification-${requestId.slice(0, 8)}-${index + 1}.${key.split(".").pop()}` };
}

export async function decideVerification(actor: Actor, requestId: string, input: { approve: boolean; note: string }, now = new Date()) {
  if (!hasPermission(actor, "VERIFICATIONS_DECIDE")) throw new AppError("FORBIDDEN");
  const r = await db.businessVerification.findUnique({ where: { id: requestId }, select: { id: true, status: true, channelId: true, submittedById: true, channel: { select: { handle: true, ownerId: true, verificationStatus: true } } } });
  if (!r) throw new AppError("NOT_FOUND");
  if (r.channel.ownerId === actor.id) throw new AppError("FORBIDDEN", "You can't verify your own channel.");
  if (r.status !== "PENDING") throw new AppError("CONFLICT", "This request was already decided.");
  const note = input.note.trim().slice(0, 1000);
  if (!input.approve && note.length < 5) throw new AppError("VALIDATION", "Tell the business what's missing.", { fieldErrors: { note: ["Tell the business what's missing."] } });

  await db.$transaction(async (tx) => {
    const { count } = await tx.businessVerification.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: input.approve ? "VERIFIED" : "REJECTED", reviewerId: actor.id, reviewerNote: note || null, decidedAt: now, expiresAt: input.approve ? new Date(now.getTime() + 365 * 86_400_000) : null } });
    if (!count) throw new AppError("CONFLICT", "Someone else just decided this request.");
    await tx.channel.update({ where: { id: r.channelId }, data: { verificationStatus: input.approve ? "VERIFIED" : "UNVERIFIED", verifiedAt: input.approve ? now : null } });
    await tx.moderationAction.create({ data: { actorId: actor.id, type: input.approve ? "VERIFY_CHANNEL" : "REVOKE_VERIFICATION", channelId: r.channelId, targetUserId: r.channel.ownerId, reasonCode: input.approve ? "request_approved" : "request_rejected", publicMessage: note || null, metadata: { requestId: r.id, from: "PENDING" } } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: input.approve ? "verification.approve" : "verification.reject", entityType: "BusinessVerification", entityId: r.id, after: { channelId: r.channelId } }, tx);
  });
  await notify({
    userId: r.channel.ownerId,
    type: "VERIFICATION_DECISION",
    title: input.approve ? `@${r.channel.handle} is now verified` : "We couldn't verify your business yet",
    body: input.approve ? "Buyers now see a verified badge on your channel and deals." : `${note} You can send a new request with updated documents.`,
    href: input.approve ? `/channels/${r.channel.handle}` : "/business/verification",
    dedupeKey: `verification:${r.id}`,
  }).catch(() => undefined);
  invalidateDeal(null, r.channel.handle);
}

/** Cron: delete documents 90 days after a decision (the decision record stays). */
export async function pruneVerificationDocs(now = new Date()) {
  const old = await db.businessVerification.findMany({ where: { status: { not: "PENDING" }, decidedAt: { lt: new Date(now.getTime() - DOC_RETENTION_DAYS * 86_400_000) }, NOT: { documentKeys: { isEmpty: true } } }, select: { id: true, documentKeys: true }, take: 200 });
  for (const r of old) {
    for (const k of r.documentKeys) await deletePrivate(k).catch(() => undefined);
    await db.businessVerification.update({ where: { id: r.id }, data: { documentKeys: [] } });
    await db.mediaAsset.updateMany({ where: { storageKey: { in: r.documentKeys } }, data: { status: "DELETED" } });
  }
  return { pruned: old.length };
}
