import "server-only";
import type { AdminPermission, PlatformRole } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { ALL_ADMIN_PERMISSIONS, canChangeRole, canManageAdmins, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";

/*
 * Admin team management (owner only). Admins hold explicit permission grants;
 * owners hold all of them implicitly. The database refuses to remove the last
 * owner (trigger), and nobody can change their own role here.
 */

export async function listStaff() {
  const rows = await db.user.findMany({
    where: { platformRole: { in: ["ADMIN", "OWNER"] }, deletedAt: null },
    orderBy: [{ platformRole: "desc" }, { createdAt: "asc" }],
    select: { id: true, name: true, email: true, image: true, platformRole: true, status: true, twoFactorEnabled: true, lastActiveAt: true, adminGrants: { select: { permission: true, createdAt: true } } },
  });
  return rows.map((r) => ({ ...r, permissions: r.adminGrants.map((g) => g.permission) }));
}

function cleanPermissions(p: string[]): AdminPermission[] {
  const set = new Set(p.filter((x): x is AdminPermission => (ALL_ADMIN_PERMISSIONS as readonly string[]).includes(x)));
  // Exporting implies viewing.
  if (set.has("ANALYTICS_EXPORT")) set.add("ANALYTICS_VIEW");
  return [...set];
}

/** Make an existing, verified member an admin with the given permissions. */
export async function addAdmin(actor: Actor, email: string, permissions: string[]) {
  if (!canManageAdmins(actor)) throw new AppError("FORBIDDEN");
  const perms = cleanPermissions(permissions);
  if (!perms.length) throw new AppError("VALIDATION", "Choose at least one permission.", { fieldErrors: { permissions: ["Choose at least one permission."] } });
  const u = await db.user.findFirst({ where: { email: email.trim().toLowerCase(), deletedAt: null }, select: { id: true, name: true, platformRole: true, status: true, emailVerified: true } });
  // Same message whether or not the email exists would hide nothing from an owner; be specific.
  if (!u) throw new AppError("NOT_FOUND", "No Outlert account uses that email. Ask them to sign up first.");
  if (!u.emailVerified) throw new AppError("CONFLICT", "That member hasn't verified their email yet.");
  if (u.status !== "ACTIVE") throw new AppError("CONFLICT", "That account isn't active.");
  if (u.platformRole !== "USER") throw new AppError("CONFLICT", "That person is already on the team.");
  if (!canChangeRole(actor, u, "ADMIN")) throw new AppError("FORBIDDEN");
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: u.id }, data: { platformRole: "ADMIN" } });
    await tx.adminGrant.createMany({ data: perms.map((permission) => ({ userId: u.id, permission, grantedById: actor.id })) });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "admin.add", entityType: "User", entityId: u.id, before: { role: "USER" }, after: { role: "ADMIN", permissions: perms } }, tx);
  });
  await notify({ userId: u.id, type: "SECURITY_ALERT", title: "You've been added to the Outlert team", body: "You now have admin access. Turn on two-step verification in Security if you haven't already.", href: "/admin" }).catch(() => undefined);
  return { id: u.id };
}

export async function setPermissions(actor: Actor, userId: string, permissions: string[]) {
  if (!canManageAdmins(actor)) throw new AppError("FORBIDDEN");
  if (userId === actor.id) throw new AppError("FORBIDDEN", "You can't change your own access.");
  const u = await db.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, platformRole: true, adminGrants: { select: { permission: true } } } });
  if (!u || u.platformRole !== "ADMIN") throw new AppError("NOT_FOUND");
  const perms = cleanPermissions(permissions);
  if (!perms.length) throw new AppError("VALIDATION", "Choose at least one permission, or remove them from the team.");
  const before = u.adminGrants.map((g) => g.permission);
  await db.$transaction(async (tx) => {
    await tx.adminGrant.deleteMany({ where: { userId, permission: { notIn: perms } } });
    await tx.adminGrant.createMany({ data: perms.filter((p) => !before.includes(p)).map((permission) => ({ userId, permission, grantedById: actor.id })), skipDuplicates: true });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "admin.permissions", entityType: "User", entityId: userId, before: { permissions: before }, after: { permissions: perms } }, tx);
  });
}

/** Change a team member's role: OWNER ↔ ADMIN, or back to USER (removes all grants). */
export async function changeRole(actor: Actor, userId: string, next: PlatformRole) {
  const u = await db.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, platformRole: true, adminGrants: { select: { permission: true } } } });
  if (!u) throw new AppError("NOT_FOUND");
  if (!canChangeRole(actor, u, next)) throw new AppError("FORBIDDEN", userId === actor.id ? "You can't change your own role." : undefined);
  try {
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { platformRole: next } });
      if (next !== "ADMIN") await tx.adminGrant.deleteMany({ where: { userId: u.id } });
      if (next === "ADMIN" && u.platformRole === "OWNER") {
        // A demoted owner keeps working access by default; the owner can trim it after.
        await tx.adminGrant.createMany({ data: ALL_ADMIN_PERMISSIONS.map((permission) => ({ userId: u.id, permission, grantedById: actor.id })), skipDuplicates: true });
      }
      await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "admin.role", entityType: "User", entityId: u.id, before: { role: u.platformRole, permissions: u.adminGrants.map((g) => g.permission) }, after: { role: next } }, tx);
    });
  } catch (e) {
    if (/last (active )?owner/.test(String((e as Error).message))) throw new AppError("CONFLICT", "Outlert must always have at least one owner.");
    throw e;
  }
  await notify({ userId: u.id, type: "SECURITY_ALERT", title: next === "USER" ? "Your Outlert team access was removed" : `Your Outlert role is now ${next === "OWNER" ? "owner" : "admin"}`, href: next === "USER" ? "/dashboard" : "/admin" }).catch(() => undefined);
}
