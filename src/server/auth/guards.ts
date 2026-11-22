import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import type { AdminPermission } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { getAuth } from "@/server/auth/auth";
import { hasPermission, isOwner, isStaff, type Actor } from "@/server/auth/permissions";
import { db } from "@/server/db/client";

/**
 * Authoritative authorization guards. Call these in every protected page,
 * layout section, Server Action and Route Handler. proxy.ts is only a UX
 * redirect and is never trusted.
 *
 * With Cache Components, anything that reads the session must render inside a
 * <Suspense> boundary (see docs/ARCHITECTURE.md § Rendering).
 */

export type Viewer = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  emailVerified: boolean;
};

/** Current signed-in user from the session (cookie cache allowed), or null. Deduped per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user;
  return { id: u.id, name: u.name, email: u.email, image: u.image ?? null, emailVerified: u.emailVerified };
});

/**
 * Fresh actor record from the database (role, status, grants). Used for every
 * privileged decision so a demotion or suspension applies on the next request.
 */
export const loadActor = cache(async (userId: string): Promise<Actor | null> => {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      platformRole: true,
      status: true,
      suspendedUntil: true,
      emailVerified: true,
      deletedAt: true,
      adminGrants: { select: { permission: true } },
    },
  });
  if (!user || user.deletedAt) return null;
  return {
    id: user.id,
    platformRole: user.platformRole,
    // A timed suspension that has run out counts as active (the cron tidies the row).
    status: user.status === "SUSPENDED" && user.suspendedUntil && user.suspendedUntil <= new Date() ? "ACTIVE" : user.status,
    emailVerified: user.emailVerified,
    permissions: user.adminGrants.map((g) => g.permission),
  };
});

export type CurrentSession = { id: string; createdAt: Date; expiresAt: Date };

/**
 * Authoritative session read that BYPASSES the signed cookie cache, so a session
 * revoked from another device (or by an admin) stops working on the next request.
 */
export const getVerifiedSession = cache(async () => {
  const result = await getAuth().api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  if (!result) return null;
  const u = result.user;
  const viewer: Viewer = {
    id: u.id,
    name: u.name,
    email: u.email,
    image: u.image ?? null,
    emailVerified: u.emailVerified,
  };
  const session: CurrentSession = {
    id: result.session.id,
    createdAt: new Date(result.session.createdAt),
    expiresAt: new Date(result.session.expiresAt),
  };
  return { viewer, session };
});

/** Signed in (live session), account active, email verified. */
export async function requireUser(): Promise<{ viewer: Viewer; actor: Actor; session: CurrentSession }> {
  const current = await getVerifiedSession();
  if (!current) throw new AppError("UNAUTHENTICATED");
  const actor = await loadActor(current.viewer.id);
  if (!actor) throw new AppError("UNAUTHENTICATED");
  if (actor.status !== "ACTIVE") throw new AppError("ACCOUNT_SUSPENDED");
  if (!actor.emailVerified) throw new AppError("EMAIL_NOT_VERIFIED");
  return { viewer: current.viewer, actor, session: current.session };
}

/** Sessions younger than this count as "recently signed in" for destructive actions. */
export const FRESH_SESSION_SECONDS = 10 * 60;

export function isFreshSession(session: CurrentSession, now = Date.now()): boolean {
  return now - session.createdAt.getTime() <= FRESH_SESSION_SECONDS * 1000;
}

/** Admin area entry: ADMIN or OWNER, active. */
export async function requireStaff() {
  const ctx = await requireUser();
  if (!isStaff(ctx.actor)) throw new AppError("FORBIDDEN");
  return ctx;
}

/** A specific admin permission (owners always pass). */
export async function requirePermission(permission: AdminPermission) {
  const ctx = await requireUser();
  if (!hasPermission(ctx.actor, permission)) throw new AppError("FORBIDDEN");
  return ctx;
}

export async function requireOwner() {
  const ctx = await requireUser();
  if (!isOwner(ctx.actor)) throw new AppError("FORBIDDEN");
  return ctx;
}

/**
 * The caller must own an ACTIVE channel. With `channelId`, that exact channel.
 * Unknown or foreign channels produce NOT_FOUND (don't reveal existence).
 */
export async function requireChannelOwner(channelId?: string) {
  const ctx = await requireUser();
  const channel = await db.channel.findFirst({
    where: { ownerId: ctx.actor.id, deletedAt: null, ...(channelId ? { id: channelId } : {}) },
    select: { id: true, handle: true, name: true, status: true, trustLevel: true },
    orderBy: { createdAt: "asc" },
  });
  if (!channel) throw new AppError("NOT_FOUND");
  if (channel.status !== "ACTIVE") throw new AppError("ACCOUNT_SUSPENDED", "This channel is suspended.");
  return { ...ctx, channel };
}
