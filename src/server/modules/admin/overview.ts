import "server-only";
import type { Actor } from "@/server/auth/permissions";
import { hasPermission } from "@/server/auth/permissions";
import { db } from "@/server/db/client";
import { adminBadges } from "./badges";

/** Headline numbers on the admin home, limited to what the actor may see. */
export async function adminOverview(actor: Actor) {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const badges = await adminBadges(actor);
  const out: { label: string; value: number; hint?: string; href?: string }[] = [];
  if (hasPermission(actor, "DEALS_MODERATE")) out.push({ label: "Deals waiting for review", value: badges["/admin/moderation"] ?? 0, href: "/admin/moderation" });
  if (hasPermission(actor, "REPORTS_REVIEW")) out.push({ label: "Reported items", value: badges["/admin/reports"] ?? 0, href: "/admin/reports" });
  if (hasPermission(actor, "APPEALS_DECIDE")) out.push({ label: "Open appeals", value: badges["/admin/appeals"] ?? 0, href: "/admin/appeals" });
  if (hasPermission(actor, "ANALYTICS_VIEW")) {
    const [users, newUsers, live] = await Promise.all([
      db.user.count({ where: { deletedAt: null } }),
      db.user.count({ where: { createdAt: { gte: since } } }),
      db.deal.count({ where: { status: "PUBLISHED", deletedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
    ]);
    out.push({ label: "Members", value: users }, { label: "New members, 7 days", value: newUsers }, { label: "Live deals", value: live });
  }
  return out;
}
