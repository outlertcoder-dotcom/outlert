import "server-only";
import { Prisma, type ReportReason } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { REPORT_REASONS } from "@/lib/moderation/policy";
import { dealPathSegment } from "@/lib/slug";
import { hasPermission, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { invalidateDeal, syncActiveDealCount } from "@/server/modules/deals/manage";
import { variantUrl } from "@/server/modules/deals/queries";
import { notify, notifyMany } from "@/server/modules/notifications/service";
import { getSetting } from "@/server/modules/settings/service";

/*
 * Member reports (Phase 8). One open report per member per target; reports on
 * the same target are reviewed together. When enough different members report a
 * live deal from a NEW or RESTRICTED channel, it's hidden until reviewed
 * (established channels stay visible, so a pile-on can't take them down).
 */

export type ReportTarget = { dealId: string; channelId?: never } | { channelId: string; dealId?: never };

export async function submitReport(reporterId: string, target: ReportTarget, input: { reason: ReportReason; details?: string }, now = new Date()) {
  const details = input.details?.trim().slice(0, 2000) || null;
  if (input.reason === "OTHER" && !details) throw new AppError("VALIDATION", "Tell us what's wrong.", { fieldErrors: { details: ["Tell us what's wrong."] } });

  let channelId: string;
  let deal: { id: string; status: string; title: string; shortId: string; channelId: string; isHiddenPendingReview: boolean } | null = null;
  if (target.dealId) {
    deal = await db.deal.findFirst({ where: { id: target.dealId, deletedAt: null, status: { in: ["PUBLISHED", "PAUSED", "EXPIRED", "PENDING_REVIEW"] } }, select: { id: true, status: true, title: true, shortId: true, channelId: true, isHiddenPendingReview: true } });
    if (!deal) throw new AppError("NOT_FOUND");
    channelId = deal.channelId;
  } else {
    channelId = target.channelId!;
  }
  const channel = await db.channel.findFirst({ where: { id: channelId, deletedAt: null }, select: { id: true, handle: true, ownerId: true, trustLevel: true } });
  if (!channel) throw new AppError("NOT_FOUND");
  if (channel.ownerId === reporterId) throw new AppError("FORBIDDEN", "You can't report your own channel or deals.");

  const where: Prisma.ReportWhereInput = { reporterId, status: { in: ["OPEN", "IN_REVIEW"] }, ...(deal ? { dealId: deal.id } : { channelId: channel.id }) };
  const existing = await db.report.findFirst({ where, select: { id: true } });
  if (existing) return { id: existing.id, duplicate: true, hidden: false };

  // Exactly one target per report (DB check): deal reports reach the channel through the deal.
  const report = await db.report.create({ data: { reporterId, dealId: deal?.id ?? null, channelId: deal ? null : channel.id, reason: input.reason, details } });

  // Auto-hide: distinct open reporters on a live deal from a channel we don't trust yet.
  let hidden = false;
  if (deal && deal.status === "PUBLISHED" && !deal.isHiddenPendingReview && (channel.trustLevel === "NEW" || channel.trustLevel === "RESTRICTED")) {
    const threshold = await getSetting<number>("moderation.autoHideReportThreshold");
    const reporters = await db.report.groupBy({ by: ["reporterId"], where: { dealId: deal.id, status: { in: ["OPEN", "IN_REVIEW"] }, reporterId: { not: null } } });
    if (reporters.length >= threshold) {
      await db.$transaction(async (tx) => {
        const { count } = await tx.deal.updateMany({ where: { id: deal!.id, status: "PUBLISHED" }, data: { status: "PENDING_REVIEW", statusChangedAt: now, isHiddenPendingReview: true } });
        if (!count) return;
        hidden = true;
        await writeAudit({ actorId: null, action: "deal.auto_hide_reports", entityType: "Deal", entityId: deal!.id, before: { status: "PUBLISHED" }, after: { status: "PENDING_REVIEW", reporters: reporters.length } }, tx);
        await syncActiveDealCount(channel.id, tx);
      });
      if (hidden) {
        await notify({ userId: channel.ownerId, type: "MODERATION_WARNING", title: `Your deal is being checked: ${deal.title}`.slice(0, 160), body: "Several people reported this deal, so it's hidden while our team takes a look. You don't need to do anything.", href: `/business/deals?tab=review`, dedupeKey: `autohide:${deal.id}:${now.toISOString().slice(0, 10)}` }).catch(() => undefined);
        invalidateDeal(deal.shortId, channel.handle);
      }
    }
  }
  return { id: report.id, duplicate: false, hidden };
}

const OPEN: Prisma.EnumReportStatusFilter<"Report"> = { in: ["OPEN", "IN_REVIEW"] };

/** Open reports grouped by what was reported, most-reported and oldest first. */
export async function reportQueue(opts: { kind?: "deal" | "channel"; page?: number; pageSize?: number } = {}) {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 15;
  const kindSql = opts.kind === "deal" ? Prisma.sql`AND r."dealId" IS NOT NULL` : opts.kind === "channel" ? Prisma.sql`AND r."dealId" IS NULL` : Prisma.empty;
  const groups = await db.$queryRaw<{ dealId: string | null; channelId: string; n: number; reporters: number; first: Date; last: Date }[]>`
    SELECT r."dealId", coalesce(r."channelId", d."channelId") AS "channelId", count(*)::int AS n, count(DISTINCT r."reporterId")::int AS reporters, min(r."createdAt") AS first, max(r."createdAt") AS last
    FROM "Report" r LEFT JOIN "Deal" d ON d.id = r."dealId"
    WHERE r.status IN ('OPEN','IN_REVIEW') ${kindSql}
    GROUP BY r."dealId", coalesce(r."channelId", d."channelId") ORDER BY count(DISTINCT r."reporterId") DESC, min(r."createdAt") ASC
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const [{ total } = { total: 0 }] = await db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM (SELECT 1 FROM "Report" r WHERE r.status IN ('OPEN','IN_REVIEW') ${kindSql} GROUP BY r."dealId", r."channelId") g`;

  const dealIds = groups.flatMap((g) => (g.dealId ? [g.dealId] : []));
  const channelIds = [...new Set(groups.map((g) => g.channelId))];
  const [deals, channels, reports] = await Promise.all([
    db.deal.findMany({ where: { id: { in: dealIds } }, select: { id: true, title: true, slug: true, shortId: true, status: true, dealPrice: true, originalPrice: true, currency: true, isHiddenPendingReview: true, images: { orderBy: { sortOrder: "asc" }, take: 1, select: { asset: { select: { variants: true } } } } } }),
    db.channel.findMany({ where: { id: { in: channelIds } }, select: { id: true, handle: true, name: true, status: true, trustLevel: true, verificationStatus: true, createdAt: true, ownerId: true, owner: { select: { id: true, name: true, email: true, status: true, platformRole: true } }, _count: { select: { deals: true } } } }),
    groups.length === 0 ? Promise.resolve([]) : db.report.findMany({ where: { status: OPEN, OR: groups.map((g) => (g.dealId ? { dealId: g.dealId } : { channelId: g.channelId })) }, orderBy: { createdAt: "desc" }, select: { id: true, dealId: true, channelId: true, reason: true, details: true, createdAt: true, reporterId: true } }),
  ]);
  const priorActions = await db.moderationAction.groupBy({ by: ["channelId"], where: { channelId: { in: channelIds }, type: { in: ["REMOVE_DEAL", "REJECT_DEAL", "WARN_USER", "SUSPEND_CHANNEL"] } }, _count: true });
  const dealBy = new Map(deals.map((d) => [d.id, d]));
  const chBy = new Map(channels.map((c) => [c.id, c]));
  const priorBy = new Map(priorActions.map((p) => [p.channelId, p._count]));

  return {
    items: groups.map((g) => {
      const list = reports.filter((r) => (g.dealId ? r.dealId === g.dealId : r.channelId === g.channelId && !r.dealId));
      const reasons = Object.entries(list.reduce<Record<string, number>>((acc, r) => ((acc[r.reason] = (acc[r.reason] ?? 0) + 1), acc), {}))
        .sort((a, b) => b[1] - a[1])
        .map(([reason, n]) => ({ reason: reason as ReportReason, label: REPORT_REASONS[reason as ReportReason].label, n }));
      const d = g.dealId ? dealBy.get(g.dealId) : undefined;
      const c = chBy.get(g.channelId)!;
      return {
        key: `${g.dealId ?? "channel"}:${g.channelId}`,
        kind: d ? ("deal" as const) : ("channel" as const),
        count: g.n,
        reporters: g.reporters,
        first: g.first.toISOString(),
        last: g.last.toISOString(),
        reasons,
        reports: list.map((r) => ({ id: r.id, reason: r.reason, details: r.details, at: r.createdAt.toISOString(), reporterId: r.reporterId })),
        deal: d ? { id: d.id, title: d.title, status: d.status, hidden: d.isHiddenPendingReview, href: `/deals/${dealPathSegment(d.slug, d.shortId)}`, price: d.dealPrice?.toString() ?? null, was: d.originalPrice?.toString() ?? null, currency: d.currency, image: d.images[0] ? variantUrl(d.images[0].asset.variants, "thumb") : null } : null,
        channel: { id: c.id, handle: c.handle, name: c.name, status: c.status, trustLevel: c.trustLevel, verified: c.verificationStatus === "VERIFIED", since: c.createdAt.toISOString(), deals: c._count.deals, priorActions: priorBy.get(c.id) ?? 0, owner: c.owner },
      };
    }),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Close a group of reports with no action. Reporters are told it was reviewed. */
export async function dismissReports(actor: Actor, reportIds: string[], note?: string, now = new Date()) {
  if (!hasPermission(actor, "REPORTS_REVIEW")) throw new AppError("FORBIDDEN");
  const reports = await db.report.findMany({ where: { id: { in: reportIds }, status: OPEN }, select: { id: true, reporterId: true, dealId: true, channelId: true } });
  if (!reports.length) throw new AppError("CONFLICT", "These reports were already handled.");
  const first = reports[0]!;
  const channelId = first.channelId ?? (first.dealId ? (await db.deal.findUnique({ where: { id: first.dealId }, select: { channelId: true } }))?.channelId ?? null : null);
  await db.$transaction(async (tx) => {
    const a = await tx.moderationAction.create({ data: { actorId: actor.id, type: "DISMISS_REPORT", dealId: first.dealId, channelId, reasonCode: "no_violation", internalNote: note?.slice(0, 2000) } });
    await tx.report.updateMany({ where: { id: { in: reports.map((r) => r.id) }, status: OPEN }, data: { status: "DISMISSED", resolutionId: a.id, resolvedAt: now } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "report.dismiss", entityType: first.dealId ? "Deal" : "Channel", entityId: first.dealId ?? first.channelId!, after: { reports: reports.length, moderationActionId: a.id } }, tx);
  });
  // A held deal goes back on show when its reports are dismissed.
  if (first.dealId) {
    const d = await db.deal.findFirst({ where: { id: first.dealId, isHiddenPendingReview: true, status: "PENDING_REVIEW" }, select: { id: true, shortId: true, channelId: true, channel: { select: { handle: true } } } });
    if (d) {
      await db.$transaction(async (tx) => {
        await tx.deal.update({ where: { id: d.id }, data: { status: "PUBLISHED", isHiddenPendingReview: false, statusChangedAt: now } });
        await syncActiveDealCount(d.channelId, tx);
      });
      invalidateDeal(d.shortId, d.channel.handle);
    }
  }
  // Nothing was removed, so the notification can point at what was reported.
  const target = first.dealId
    ? await db.deal.findUnique({ where: { id: first.dealId }, select: { slug: true, shortId: true } }).then((d) => (d ? `/deals/${dealPathSegment(d.slug, d.shortId)}` : null))
    : first.channelId
      ? await db.channel.findUnique({ where: { id: first.channelId }, select: { handle: true } }).then((c) => (c ? `/channels/${c.handle}` : null))
      : null;
  await tellReporters(reports.map((r) => r.reporterId), false, target);
}

/** Closes the loop with reporters. `href`: the reported item when it stays up; none when it was taken down. */
export async function tellReporters(reporterIds: (string | null)[], actioned: boolean, href: string | null = null) {
  const ids = [...new Set(reporterIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return;
  await notifyMany(ids, {
    type: "REPORT_UPDATE",
    title: actioned ? "Thanks — we took action on your report" : "We reviewed your report",
    body: actioned ? "What you reported broke our rules and has been dealt with." : "We didn't find a rule violation this time. Thanks for helping keep Outlert safe.",
    href: actioned || !href ? undefined : href,
  }).catch((e) => console.error("[reports] notify", e));
}

/** Reporter ids for a set of reports (used after an enforcement action resolved them). */
export async function reportersOf(reportIds: string[]) {
  const rows = await db.report.findMany({ where: { id: { in: reportIds } }, select: { reporterId: true } });
  return rows.map((r) => r.reporterId);
}

export function openReportCount() {
  return db.report.count({ where: { status: OPEN } });
}
