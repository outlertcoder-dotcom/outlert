import "server-only";
import type { Actor } from "@/server/auth/permissions";
import { hasPermission } from "@/server/auth/permissions";
import { db } from "@/server/db/client";

/** Counts shown next to admin nav items (work waiting). */
export async function adminBadges(actor: Actor): Promise<Record<string, number>> {
  const [pending, flaggedReviews, reports, appeals, verifications] = await Promise.all([
    hasPermission(actor, "DEALS_MODERATE") ? db.deal.count({ where: { status: "PENDING_REVIEW", deletedAt: null } }) : 0,
    hasPermission(actor, "DEALS_MODERATE") ? db.dealReview.count({ where: { flagCount: { gt: 0 }, hiddenAt: null } }) : 0,
    hasPermission(actor, "REPORTS_REVIEW") ? db.report.groupBy({ by: ["dealId", "channelId"], where: { status: { in: ["OPEN", "IN_REVIEW"] } } }).then((g) => g.length) : 0,
    hasPermission(actor, "APPEALS_DECIDE") ? db.appeal.count({ where: { status: "OPEN" } }) : 0,
    hasPermission(actor, "VERIFICATIONS_DECIDE") ? db.businessVerification.count({ where: { status: "PENDING" } }) : 0,
  ]);
  return { "/admin/moderation": pending, "/admin/reviews": flaggedReviews, "/admin/reports": reports, "/admin/appeals": appeals, "/admin/verifications": verifications };
}
