import "server-only";
import { headers } from "next/headers";
import { AppError } from "@/lib/errors";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { clientIp } from "@/server/http";
import { recordEvents, requestContext } from "@/server/modules/analytics/events";

/*
 * Viewer ↔ deal interactions: views (+ history), saves, contact reveal.
 * Saves are idempotent; counters change only when a row is really added/removed.
 */

async function eventContext(userId: string | null) {
  const h = await headers();
  return requestContext(h, userId, clientIp(new Request("http://x", { headers: h })));
}

async function publicDeal(dealId: string) {
  const d = await db.deal.findFirst({ where: { AND: [publicDealWhere(), { id: dealId }] }, select: { id: true, channelId: true, channel: { select: { ownerId: true } } } });
  if (!d) throw new AppError("NOT_FOUND", "This deal is no longer available.");
  return d;
}

/**
 * Called after the deal page renders (via after()). Request headers must be read
 * BEFORE after() and passed in (headers() isn't available inside the callback). Never throws.
 */
export async function recordDealView(deal: { id: string; channelId: string }, userId: string | null, surface: string | null, h: Headers) {
  try {
    const ctx = requestContext(h, userId, clientIp(new Request("http://x", { headers: h })));
    if (!ctx) return;
    if (userId) {
      const own = await db.channel.count({ where: { id: deal.channelId, ownerId: userId } });
      if (own) return;
      await db.dealViewHistory.upsert({
        where: { userId_dealId: { userId, dealId: deal.id } },
        create: { userId, dealId: deal.id },
        update: { viewedAt: new Date() },
      });
    }
    await recordEvents([{ ...ctx, type: "VIEW", dealId: deal.id, channelId: deal.channelId, surface }]);
  } catch (e) {
    console.error("[deals] recordDealView", e);
  }
}

export async function setSaved(userId: string, dealId: string, saved: boolean): Promise<{ saved: boolean; saveCount: number }> {
  if (saved) {
    const d = await publicDeal(dealId);
    const result = await db.$transaction(async (tx) => {
      const { count } = await tx.savedDeal.createMany({ data: [{ userId, dealId }], skipDuplicates: true });
      const deal = count
        ? await tx.deal.update({ where: { id: dealId }, data: { saveCount: { increment: 1 } }, select: { saveCount: true } })
        : await tx.deal.findUniqueOrThrow({ where: { id: dealId }, select: { saveCount: true } });
      return { added: count > 0, saveCount: deal.saveCount };
    });
    if (result.added && d.channel.ownerId !== userId) {
      const ctx = await eventContext(userId);
      if (ctx) await recordEvents([{ ...ctx, type: "SAVE", dealId, channelId: d.channelId }]).catch(() => undefined);
    }
    return { saved: true, saveCount: result.saveCount };
  }
  // Unsaving works even if the deal has since expired or been removed.
  return db.$transaction(async (tx) => {
    const { count } = await tx.savedDeal.deleteMany({ where: { userId, dealId } });
    const deal = count
      ? await tx.deal.update({ where: { id: dealId }, data: { saveCount: { decrement: 1 } }, select: { saveCount: true } })
      : await tx.deal.findUnique({ where: { id: dealId }, select: { saveCount: true } });
    return { saved: false, saveCount: Math.max(0, deal?.saveCount ?? 0) };
  });
}

export type ContactInfo = { phone: string | null; whatsapp: string | null; email: string | null; channelName: string };

/** Contact details are revealed on request (not in page HTML) to limit scraping. */
export async function revealContact(dealId: string, userId: string | null): Promise<ContactInfo> {
  const d = await db.deal.findFirst({
    where: { AND: [publicDealWhere(), { id: dealId }] },
    select: { id: true, channelId: true, contactPhoneE164: true, channel: { select: { name: true, ownerId: true, phoneE164: true, whatsappE164: true, publicEmail: true } } },
  });
  if (!d) throw new AppError("NOT_FOUND", "This deal is no longer available.");
  const info = { phone: d.contactPhoneE164 ?? d.channel.phoneE164, whatsapp: d.channel.whatsappE164, email: d.channel.publicEmail, channelName: d.channel.name };
  if (!info.phone && !info.whatsapp && !info.email) throw new AppError("NOT_FOUND", "This seller hasn't shared contact details.");
  if (d.channel.ownerId !== userId) {
    const ctx = await eventContext(userId);
    if (ctx) await recordEvents([{ ...ctx, type: "CONTACT_CLICK", dealId: d.id, channelId: d.channelId }]).catch(() => undefined);
  }
  return info;
}

/* ---- Saved & history lists (dashboard) ---- */

export async function clearHistory(userId: string) {
  const { count } = await db.dealViewHistory.deleteMany({ where: { userId } });
  return count;
}

export async function removeFromHistory(userId: string, dealId: string) {
  await db.dealViewHistory.deleteMany({ where: { userId, dealId } });
}

export async function isSaved(userId: string, dealId: string): Promise<boolean> {
  return (await db.savedDeal.count({ where: { userId, dealId } })) > 0;
}
