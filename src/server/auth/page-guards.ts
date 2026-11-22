import "server-only";
import { notFound, redirect } from "next/navigation";
import { isAppError } from "@/lib/errors";
import { requireUser } from "@/server/auth/guards";
import type { AdminPermission } from "@/generated/prisma/enums";
import { hasPermission, isOwner, isStaff } from "@/server/auth/permissions";

/**
 * Page-level wrapper around requireUser(): instead of throwing, send the visitor
 * to the right place (sign in, verify email, or home if suspended).
 * Call inside a <Suspense> boundary (it reads the session).
 */
export async function requireUserPage(currentPath: string) {
  try {
    return await requireUser();
  } catch (e) {
    if (isAppError(e)) {
      if (e.code === "EMAIL_NOT_VERIFIED") redirect("/verify-email");
      if (e.code === "ACCOUNT_SUSPENDED") redirect("/login?suspended=1");
      if (e.code === "UNAUTHENTICATED") redirect(`/login?next=${encodeURIComponent(currentPath)}`);
    }
    throw e;
  }
}

/**
 * Business pages: signed-in owner of an ACTIVE channel. No channel → the upgrade page;
 * suspended channel → the business dashboard shows a notice (status is returned).
 */
export async function requireChannelOwnerPage(currentPath: string) {
  const ctx = await requireUserPage(currentPath);
  const { getEditableChannel } = await import("@/server/modules/channels/manage");
  const channel = await getEditableChannel(ctx.actor.id);
  if (!channel) redirect("/business/upgrade");
  return { ...ctx, channel };
}

/** Staff pages: signed in + permission. Everyone else gets a plain 404 (admin URLs aren't advertised). */
export async function requirePermissionPage(permission: AdminPermission, currentPath: string) {
  const ctx = await requireUserPage(currentPath);
  if (!hasPermission(ctx.actor, permission)) notFound();
  return ctx;
}

/** Any staff page (admins and owners). Others get a 404. */
export async function requireStaffPage(currentPath: string) {
  const ctx = await requireUserPage(currentPath);
  if (!isStaff(ctx.actor)) notFound();
  return ctx;
}

/** Owner-only pages. Everyone else gets a 404. */
export async function requireOwnerPage(currentPath: string) {
  const ctx = await requireUserPage(currentPath);
  if (!isOwner(ctx.actor)) notFound();
  return ctx;
}
