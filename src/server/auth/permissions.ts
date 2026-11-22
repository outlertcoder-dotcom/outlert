/**
 * RBAC rules from docs/RBAC_PERMISSIONS.md as PURE functions (no I/O), so every
 * rule is unit-tested. Guards load the actor from the database and call these.
 */
import type { AccountStatus, AdminPermission, PlatformRole } from "@/generated/prisma/enums";

export type Actor = {
  id: string;
  platformRole: PlatformRole;
  status: AccountStatus;
  emailVerified: boolean;
  /** Admin grants. Ignored for OWNER (owners hold every permission). */
  permissions: readonly AdminPermission[];
};

export type TargetUser = { id: string; platformRole: PlatformRole };

const RANK: Record<PlatformRole, number> = { USER: 0, ADMIN: 1, OWNER: 2 };

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  "REPORTS_REVIEW",
  "DEALS_MODERATE",
  "DEALS_REMOVE",
  "USERS_VIEW",
  "USERS_SUSPEND",
  "CHANNELS_REVIEW",
  "CHANNELS_SUSPEND",
  "VERIFICATIONS_DECIDE",
  "APPEALS_DECIDE",
  "CATEGORIES_MANAGE",
  "ANALYTICS_VIEW",
  "ANALYTICS_EXPORT",
  "AUDIT_VIEW",
];

/** Permission presets offered in the owner UI. */
export const PERMISSION_PRESETS: Record<string, readonly AdminPermission[]> = {
  Moderator: ["REPORTS_REVIEW", "DEALS_MODERATE", "DEALS_REMOVE", "CHANNELS_REVIEW", "USERS_VIEW"],
  "Trust & Safety Lead": [
    "REPORTS_REVIEW",
    "DEALS_MODERATE",
    "DEALS_REMOVE",
    "USERS_VIEW",
    "USERS_SUSPEND",
    "CHANNELS_REVIEW",
    "CHANNELS_SUSPEND",
    "VERIFICATIONS_DECIDE",
    "APPEALS_DECIDE",
    "AUDIT_VIEW",
  ],
  Analyst: ["ANALYTICS_VIEW", "ANALYTICS_EXPORT"],
};

export function isActive(actor: Actor): boolean {
  return actor.status === "ACTIVE";
}

export function isOwner(actor: Actor): boolean {
  return isActive(actor) && actor.platformRole === "OWNER";
}

export function isStaff(actor: Actor): boolean {
  return isActive(actor) && (actor.platformRole === "ADMIN" || actor.platformRole === "OWNER");
}

/** Owner holds every permission; an admin needs the explicit grant; users hold none. */
export function hasPermission(actor: Actor, permission: AdminPermission): boolean {
  if (!isActive(actor)) return false;
  if (actor.platformRole === "OWNER") return true;
  if (actor.platformRole === "ADMIN") return actor.permissions.includes(permission);
  return false;
}

/**
 * Hierarchy rule: an actor may act on a target only if the target's role is
 * strictly lower. Owners may also act on other owners (last-owner protection is
 * enforced separately in a transaction + DB trigger). Nobody acts on themselves
 * through admin tools.
 */
export function canActOnUser(actor: Actor, target: TargetUser): boolean {
  if (!isActive(actor) || actor.id === target.id) return false;
  if (actor.platformRole === "OWNER") return true;
  return RANK[actor.platformRole] > RANK[target.platformRole];
}

/** Only owners manage admins (create, promote, demote, block, remove, grant). */
export function canManageAdmins(actor: Actor): boolean {
  return isOwner(actor);
}

export function canSuspendUser(actor: Actor, target: TargetUser): boolean {
  return hasPermission(actor, "USERS_SUSPEND") && canActOnUser(actor, target);
}

/** Changing a role: owner-only, never on yourself, never to/from OWNER by a non-owner. */
export function canChangeRole(actor: Actor, target: TargetUser, nextRole: PlatformRole): boolean {
  if (!isOwner(actor) || actor.id === target.id) return false;
  return target.platformRole !== nextRole;
}

/** Appeals must be decided by someone other than the admin who took the action. */
export function canDecideAppeal(actor: Actor, originalActorId: string): boolean {
  return hasPermission(actor, "APPEALS_DECIDE") && actor.id !== originalActorId;
}

/** Members need a verified email and an active account to upgrade to a channel. */
export function canCreateChannel(actor: Actor, existingChannels: number, maxPerUser: number): boolean {
  return isActive(actor) && actor.emailVerified && existingChannels < maxPerUser;
}
