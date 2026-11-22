import "server-only";
import type { AccountStatus, ChannelStatus, DealStatus, PlatformRole, Prisma, TrustLevel } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { dealPathSegment } from "@/lib/slug";
import { db } from "@/server/db/client";

/*
 * Read-side queries for the admin panel (users, channels, deals, audit log).
 * Permission checks happen in the pages; these return only what admins need
 * (no password hashes, tokens or raw IPs ever leave the DB layer).
 */

const PAGE = 25;
const pages = (total: number, size = PAGE) => Math.max(1, Math.ceil(total / size));
const like = (q: string) => ({ contains: q, mode: "insensitive" as const });

// ------------------------------------------------------------- users

export async function listUsers(f: { q?: string; status?: AccountStatus; role?: PlatformRole; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim().slice(0, 100);
  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(f.status ? { status: f.status } : {}),
    ...(f.role ? { platformRole: f.role } : {}),
    ...(q ? { OR: [{ email: like(q) }, { name: like(q) }, { id: q }, { channels: { some: { handle: like(q.replace(/^@/, "")) } } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, name: true, email: true, emailVerified: true, image: true, platformRole: true, status: true, suspendedUntil: true, createdAt: true, lastActiveAt: true, channels: { where: { deletedAt: null }, select: { handle: true, status: true }, take: 1 }, _count: { select: { modTargets: true } } },
    }),
    db.user.count({ where }),
  ]);
  return { items: rows, total, page, pageCount: pages(total) };
}

export async function userDetail(id: string) {
  const u = await db.user.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      image: true,
      platformRole: true,
      status: true,
      suspendedUntil: true,
      twoFactorEnabled: true,
      countryCode: true,
      postalCode: true,
      createdAt: true,
      lastActiveAt: true,
      accounts: { select: { providerId: true } },
      adminGrants: { select: { permission: true } },
      channels: { where: { deletedAt: null }, select: { id: true, handle: true, name: true, status: true, trustLevel: true, verificationStatus: true, followerCount: true, activeDealCount: true, createdAt: true } },
      _count: { select: { sessions: true, follows: true, savedDeals: true, reports: true } },
    },
  });
  if (!u) throw new AppError("NOT_FOUND");
  const [history, reportsAgainst] = await Promise.all([
    db.moderationAction.findMany({ where: { targetUserId: id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, type: true, reasonCode: true, publicMessage: true, internalNote: true, createdAt: true, actor: { select: { name: true } }, deal: { select: { title: true } }, appeals: { select: { status: true } } } }),
    db.report.count({ where: { OR: [{ channel: { ownerId: id } }, { deal: { channel: { ownerId: id } } }] } }),
  ]);
  return { ...u, history, reportsAgainst };
}

// ------------------------------------------------------------- channels

export async function listChannels(f: { q?: string; status?: ChannelStatus; trust?: TrustLevel; verified?: boolean; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim().replace(/^@/, "").slice(0, 100);
  const where: Prisma.ChannelWhereInput = {
    deletedAt: null,
    ...(f.status ? { status: f.status } : {}),
    ...(f.trust ? { trustLevel: f.trust } : {}),
    ...(f.verified !== undefined ? { verificationStatus: f.verified ? "VERIFIED" : { not: "VERIFIED" } } : {}),
    ...(q ? { OR: [{ handle: like(q) }, { name: like(q) }, { owner: { email: like(q) } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.channel.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, handle: true, name: true, kind: true, status: true, trustLevel: true, verificationStatus: true, followerCount: true, activeDealCount: true, createdAt: true, avatarKey: true, owner: { select: { id: true, name: true, email: true } } },
    }),
    db.channel.count({ where }),
  ]);
  // Open reports on the channel itself or any of its deals.
  const ids = rows.map((r) => r.id);
  const counts = ids.length
    ? await db.$queryRaw<{ id: string; n: number }[]>`SELECT coalesce(r."channelId", d."channelId") AS id, count(*)::int AS n FROM "Report" r LEFT JOIN "Deal" d ON d.id = r."dealId" WHERE r.status IN ('OPEN','IN_REVIEW') AND coalesce(r."channelId", d."channelId") = ANY(${ids}) GROUP BY 1`
    : [];
  const by = new Map(counts.map((c) => [c.id, c.n]));
  return { items: rows.map((r) => ({ ...r, openReports: by.get(r.id) ?? 0 })), total, page, pageCount: pages(total) };
}

export async function channelAdminDetail(id: string) {
  const c = await db.channel.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      handle: true,
      name: true,
      kind: true,
      description: true,
      status: true,
      trustLevel: true,
      verificationStatus: true,
      verifiedAt: true,
      followerCount: true,
      activeDealCount: true,
      websiteUrl: true,
      publicEmail: true,
      phoneE164: true,
      createdAt: true,
      owner: { select: { id: true, name: true, email: true, platformRole: true, status: true } },
      address: { select: { city: true, region: true, countryCode: true } },
    },
  });
  if (!c) throw new AppError("NOT_FOUND");
  const [history, deals, reports, statusCounts] = await Promise.all([
    db.moderationAction.findMany({ where: { channelId: id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, type: true, reasonCode: true, publicMessage: true, internalNote: true, createdAt: true, actor: { select: { name: true } }, deal: { select: { title: true } } } }),
    db.deal.findMany({ where: { channelId: id, deletedAt: null }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, title: true, slug: true, shortId: true, status: true, viewCount: true, createdAt: true } }),
    db.report.groupBy({ by: ["status"], where: { OR: [{ channelId: id }, { deal: { channelId: id } }] }, _count: true }),
    db.deal.groupBy({ by: ["status"], where: { channelId: id, deletedAt: null }, _count: true }),
  ]);
  return {
    ...c,
    history,
    deals: deals.map((d) => ({ ...d, href: `/deals/${dealPathSegment(d.slug, d.shortId)}` })),
    reports: Object.fromEntries(reports.map((r) => [r.status, r._count])) as Record<string, number>,
    dealCounts: Object.fromEntries(statusCounts.map((r) => [r.status, r._count])) as Record<string, number>,
  };
}

// ------------------------------------------------------------- deals

export async function listAdminDeals(f: { q?: string; status?: DealStatus; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim().slice(0, 100);
  const where: Prisma.DealWhereInput = {
    deletedAt: null,
    ...(f.status ? { status: f.status } : {}),
    ...(q ? { OR: [{ title: like(q) }, { shortId: q }, { id: q }, { channel: { handle: like(q.replace(/^@/, "")) } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.deal.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, title: true, slug: true, shortId: true, status: true, riskScore: true, viewCount: true, dealPrice: true, originalPrice: true, currency: true, createdAt: true, statusChangedAt: true, channel: { select: { id: true, handle: true, name: true, trustLevel: true } }, _count: { select: { reports: { where: { status: { in: ["OPEN", "IN_REVIEW"] } } } } } },
    }),
    db.deal.count({ where }),
  ]);
  return { items: rows.map((d) => ({ ...d, href: `/deals/${dealPathSegment(d.slug, d.shortId)}` })), total, page, pageCount: pages(total) };
}

// ------------------------------------------------------------- audit log

export async function listAudit(f: { action?: string; actor?: string; entity?: string; before?: string }) {
  const take = 50;
  const where: Prisma.AuditLogWhereInput = {
    ...(f.action ? { action: { startsWith: f.action.slice(0, 60) } } : {}),
    ...(f.entity ? { entityId: f.entity.trim().slice(0, 60) } : {}),
    ...(f.actor ? { actor: { email: like(f.actor.trim().slice(0, 100)) } } : {}),
    ...(f.before && /^\d+$/.test(f.before) ? { id: { lt: BigInt(f.before) } } : {}),
  };
  const rows = await db.auditLog.findMany({ where, orderBy: { id: "desc" }, take: take + 1, select: { id: true, action: true, entityType: true, entityId: true, before: true, after: true, actorRole: true, createdAt: true, actor: { select: { id: true, name: true, email: true } } } });
  const more = rows.length > take;
  const items = rows.slice(0, take).map((r) => ({ ...r, id: r.id.toString() }));
  return { items, next: more ? items[items.length - 1]!.id : null };
}

/** Distinct audit action prefixes for the filter (e.g. "deal", "user", "admin"). */
export async function auditActionGroups() {
  const rows = await db.$queryRaw<{ g: string }[]>`SELECT DISTINCT split_part(action, '.', 1) AS g FROM "AuditLog" ORDER BY 1`;
  return rows.map((r) => r.g);
}
