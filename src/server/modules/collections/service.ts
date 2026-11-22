import "server-only";
import { AppError } from "@/lib/errors";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { cardSelect, toCard } from "@/server/modules/deals/queries";

/*
 * Collections (Phase 9): named lists of deals a member curates, private by
 * default, optionally shared by link. Owners only see and change their own.
 */

export const MAX_COLLECTIONS = 50;
export const MAX_ITEMS = 200;

function clean(input: { name: string; description?: string | null }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) throw new AppError("VALIDATION", "Give the collection a name (up to 80 characters).", { fieldErrors: { name: ["Give the collection a name (up to 80 characters)."] } });
  const description = input.description?.trim().slice(0, 500) || null;
  return { name, description };
}

async function own(userId: string, id: string) {
  const c = await db.dealCollection.findFirst({ where: { id, userId }, select: { id: true, isPublic: true, _count: { select: { items: true } } } });
  if (!c) throw new AppError("NOT_FOUND");
  return c;
}

export async function listCollections(userId: string) {
  const rows = await db.dealCollection.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, description: true, isPublic: true, updatedAt: true, _count: { select: { items: true } }, items: { orderBy: { addedAt: "desc" }, take: 4, select: { deal: { select: cardSelect } } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, isPublic: r.isPublic, updatedAt: r.updatedAt.toISOString(), count: r._count.items, covers: r.items.map((i) => toCard(i.deal)).map((d) => ({ image: d.image, icon: d.category.icon, title: d.title })) }));
}

export async function createCollection(userId: string, input: { name: string; description?: string; isPublic?: boolean; dealId?: string }) {
  const v = clean(input);
  if ((await db.dealCollection.count({ where: { userId } })) >= MAX_COLLECTIONS) throw new AppError("CONFLICT", `You can have up to ${MAX_COLLECTIONS} collections.`);
  const c = await db.dealCollection.create({ data: { userId, ...v, isPublic: Boolean(input.isPublic) }, select: { id: true } });
  if (input.dealId) await addToCollection(userId, c.id, input.dealId);
  return c;
}

export async function updateCollection(userId: string, id: string, input: { name: string; description?: string | null; isPublic: boolean }) {
  await own(userId, id);
  await db.dealCollection.update({ where: { id }, data: { ...clean(input), isPublic: input.isPublic } });
}

export async function deleteCollection(userId: string, id: string) {
  await own(userId, id);
  await db.dealCollection.delete({ where: { id } });
}

export async function addToCollection(userId: string, id: string, dealId: string) {
  const c = await own(userId, id);
  if (c._count.items >= MAX_ITEMS) throw new AppError("CONFLICT", `A collection can hold up to ${MAX_ITEMS} deals.`);
  const deal = await db.deal.findFirst({ where: { id: dealId, ...publicDealWhere() }, select: { id: true } });
  if (!deal) throw new AppError("NOT_FOUND");
  await db.dealCollectionItem.upsert({ where: { collectionId_dealId: { collectionId: id, dealId } }, create: { collectionId: id, dealId }, update: {} });
  await db.dealCollection.update({ where: { id }, data: { updatedAt: new Date() } });
}

export async function removeFromCollection(userId: string, id: string, dealId: string) {
  await own(userId, id);
  await db.dealCollectionItem.deleteMany({ where: { collectionId: id, dealId } });
}

/** The member's collections with a flag for whether each already holds the deal (for the picker). */
export async function collectionsForDeal(userId: string, dealId: string) {
  const rows = await db.dealCollection.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, isPublic: true, items: { where: { dealId }, select: { dealId: true } } } });
  return rows.map((r) => ({ id: r.id, name: r.name, isPublic: r.isPublic, has: r.items.length > 0 }));
}

/** A collection page: the owner always; anyone else only when it's shared. Ended deals stay listed but marked. */
export async function getCollection(id: string, viewerId: string | null) {
  const c = await db.dealCollection.findUnique({
    where: { id },
    select: { id: true, name: true, description: true, isPublic: true, userId: true, updatedAt: true, user: { select: { name: true, deletedAt: true } }, items: { orderBy: { addedAt: "desc" }, take: MAX_ITEMS, select: { deal: { select: { ...cardSelect, status: true, deletedAt: true, isHiddenPendingReview: true, channel: { select: { ...cardSelect.channel.select, status: true } } } } } } },
  });
  if (!c || c.user.deletedAt) return null;
  const isOwner = c.userId === viewerId;
  if (!c.isPublic && !isOwner) return null;
  const visible = c.items.filter((i) => !i.deal.deletedAt && !i.deal.isHiddenPendingReview && i.deal.channel.status === "ACTIVE" && ["PUBLISHED", "EXPIRED"].includes(i.deal.status));
  const now = Date.now();
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    isPublic: c.isPublic,
    isOwner,
    ownerName: c.user.name.split(" ")[0] ?? "A member",
    updatedAt: c.updatedAt.toISOString(),
    live: visible.filter((i) => i.deal.status === "PUBLISHED" && (!i.deal.expiresAt || i.deal.expiresAt.getTime() > now)).map((i) => toCard(i.deal)),
    ended: visible.filter((i) => !(i.deal.status === "PUBLISHED" && (!i.deal.expiresAt || i.deal.expiresAt.getTime() > now))).map((i) => toCard(i.deal)),
    hiddenCount: c.items.length - visible.length,
    now,
  };
}
