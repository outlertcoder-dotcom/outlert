"use server";

import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import type { NotificationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { setPasswordSchema } from "@/lib/validation/auth";
import { deleteAccountSchema, interestsSchema, profileSchema } from "@/lib/validation/account";
import { runAction } from "@/server/actions";
import { writeAudit } from "@/server/audit";
import { getAuth } from "@/server/auth/auth";
import { isFreshSession, requireUser } from "@/server/auth/guards";
import { db } from "@/server/db/client";
import { clientIp } from "@/server/http";
import { onPasswordChanged } from "@/server/modules/account/lifecycle";
import {
  deleteAccount,
  revokeOtherSessions,
  revokeSession,
  setInterests,
  updateProfile,
} from "@/server/modules/account/service";
import { markAllRead, markRead, setPreference } from "@/server/modules/notifications/service";
import { NOTIFICATION_DEFAULTS } from "@/server/modules/notifications/types";
import { enforceRateLimit } from "@/server/ratelimit";

/*
 * Account Server Actions. Each one authenticates with requireUser() (live
 * session, active, verified), validates with Zod, and returns an ActionResult.
 * The user id ALWAYS comes from the session, never from the client.
 */

async function requestMeta() {
  const h = await headers();
  const req = new Request("http://internal", { headers: h });
  return { ip: clientIp(req), userAgent: h.get("user-agent") };
}

export async function updateProfileAction(input: unknown) {
  return runAction(profileSchema, input, async (data) => {
    const { actor } = await requireUser();
    await enforceRateLimit("account.update", actor.id);
    await updateProfile(actor.id, data);
    refresh();
  });
}

export async function setInterestsAction(input: unknown) {
  return runAction(interestsSchema, input, async ({ categoryIds }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("account.update", actor.id);
    const count = await setInterests(actor.id, categoryIds);
    refresh();
    return { count };
  });
}

const prefSchema = z.object({
  type: z.enum(Object.keys(NOTIFICATION_DEFAULTS) as [NotificationType, ...NotificationType[]]),
  channel: z.enum(["inApp", "email"]),
  enabled: z.boolean(),
});

export async function setNotificationPreferenceAction(input: unknown) {
  return runAction(prefSchema, input, async ({ type, channel, enabled }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("account.update", actor.id);
    return setPreference(actor.id, type, { [channel]: enabled });
  });
}

const idsSchema = z.object({ ids: z.array(z.string().max(64)).min(1).max(50) });

export async function markNotificationsReadAction(input: unknown) {
  return runAction(idsSchema, input, async ({ ids }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("notifications.read", actor.id);
    const updated = await markRead(actor.id, ids);
    refresh();
    return { updated };
  });
}

export async function markAllNotificationsReadAction() {
  return runAction(z.object({}), {}, async () => {
    const { actor } = await requireUser();
    await enforceRateLimit("notifications.read", actor.id);
    const updated = await markAllRead(actor.id);
    refresh();
    return { updated };
  });
}

export async function revokeSessionAction(input: unknown) {
  return runAction(z.object({ sessionId: z.string().min(1).max(64) }), input, async ({ sessionId }) => {
    const { actor, session } = await requireUser();
    await enforceRateLimit("account.security", actor.id);
    await revokeSession(actor.id, sessionId, session.id);
    await writeAudit({
      actorId: actor.id,
      action: "session.revoke",
      entityType: "Session",
      entityId: sessionId,
      ...(await requestMeta()),
    });
    refresh();
  });
}

export async function revokeOtherSessionsAction() {
  return runAction(z.object({}), {}, async () => {
    const { actor, session } = await requireUser();
    await enforceRateLimit("account.security", actor.id);
    const count = await revokeOtherSessions(actor.id, session.id);
    await writeAudit({
      actorId: actor.id,
      action: "session.revoke_others",
      entityType: "User",
      entityId: actor.id,
      after: { count },
      ...(await requestMeta()),
    });
    refresh();
    return { count };
  });
}

/** Google-only accounts can add a password. Requires a sign-in within the last 10 minutes. */
export async function setPasswordAction(input: unknown) {
  return runAction(setPasswordSchema, input, async ({ newPassword }) => {
    const { actor, session } = await requireUser();
    await enforceRateLimit("account.security", actor.id);
    const hasPassword = await db.account.count({ where: { userId: actor.id, providerId: "credential" } });
    if (hasPassword) throw new AppError("INVALID_STATE", "Your account already has a password. Use “Change password”.");
    if (!isFreshSession(session)) {
      throw new AppError(
        "FORBIDDEN",
        "For your security, sign out and sign back in, then add a password within 10 minutes.",
      );
    }
    await getAuth().api.setPassword({ body: { newPassword }, headers: await headers() });
    await writeAudit({
      actorId: actor.id,
      action: "password.set",
      entityType: "User",
      entityId: actor.id,
      ...(await requestMeta()),
    });
    await onPasswordChanged(actor.id, "set");
    refresh();
  });
}

/**
 * Delete the account. Re-authentication: password for password accounts,
 * a sign-in within 10 minutes for Google-only accounts. The user must also type
 * their email address to confirm.
 */
export async function deleteAccountAction(input: unknown) {
  return runAction(deleteAccountSchema, input, async ({ confirmEmail, password }) => {
    const { actor, viewer, session } = await requireUser();
    await enforceRateLimit("account.security", actor.id);
    if (confirmEmail !== viewer.email.toLowerCase()) {
      throw new AppError("VALIDATION", undefined, {
        fieldErrors: { confirmEmail: ["Type your email address exactly"] },
      });
    }
    const hasPassword = await db.account.count({ where: { userId: actor.id, providerId: "credential" } });
    if (hasPassword) {
      if (!password)
        throw new AppError("VALIDATION", undefined, { fieldErrors: { password: ["Enter your password"] } });
      try {
        await getAuth().api.verifyPassword({ body: { password }, headers: await headers() });
      } catch {
        throw new AppError("VALIDATION", undefined, { fieldErrors: { password: ["That password isn't correct"] } });
      }
    } else if (!isFreshSession(session)) {
      throw new AppError(
        "FORBIDDEN",
        "For your security, sign out and sign back in with Google, then delete your account within 10 minutes.",
      );
    }

    await deleteAccount(actor.id, await requestMeta());

    // The session rows are gone; clear the browser's auth cookies too.
    const jar = await cookies();
    for (const c of jar.getAll()) {
      if (c.name.includes("outlert.")) jar.delete(c.name);
    }
  });
}
