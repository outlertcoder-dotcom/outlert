import "server-only";
import { db } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/modules/notifications/service";
import { summarizeUserAgent } from "@/lib/user-agent";
import { siteConfig } from "@/config/site";

/**
 * Account lifecycle side effects, called from Better Auth hooks.
 * Every function here is idempotent and never throws into the auth flow:
 * a failed welcome message must not block someone from signing in.
 */

async function safely(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error(`[account:${label}]`, e);
  }
}

/** First verified moment of an account (email link or Google sign-up). */
export async function onUserVerified(userId: string): Promise<void> {
  await safely("verified", async () => {
    await notify({
      userId,
      type: "SYSTEM_ANNOUNCEMENT",
      title: `Welcome to ${siteConfig.name}`,
      body: "Follow shops and sellers to see their deals first. You can tune notifications in Settings.",
      href: "/dashboard",
      dedupeKey: "welcome",
    });
    await maybeBootstrapOwner(userId);
  });
}

/**
 * Grants OWNER to the configured OWNER_EMAIL, once, when that email is verified
 * and the platform has no active owner. Serialized with an advisory lock so two
 * concurrent verifications can't both win. Audited.
 */
export async function maybeBootstrapOwner(userId: string): Promise<boolean> {
  const ownerEmail = serverEnv().OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail) return false;

  const promoted = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('owner_bootstrap'))`;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerified: true, platformRole: true, status: true, deletedAt: true },
    });
    if (!user || user.deletedAt || user.status !== "ACTIVE" || !user.emailVerified) return false;
    if (user.email.toLowerCase() !== ownerEmail || user.platformRole === "OWNER") return false;
    const owners = await tx.user.count({ where: { platformRole: "OWNER", status: "ACTIVE", deletedAt: null } });
    if (owners > 0) return false;

    await tx.user.update({ where: { id: user.id }, data: { platformRole: "OWNER" } });
    await writeAudit(
      {
        actorId: null,
        action: "owner.bootstrap",
        entityType: "User",
        entityId: user.id,
        before: { platformRole: user.platformRole },
        after: { platformRole: "OWNER" },
      },
      tx,
    );
    return true;
  });

  if (promoted) {
    await notify({
      userId,
      type: "SECURITY_ALERT",
      title: "You're the platform owner",
      body: "Your account now has full owner access. Turn on two-factor authentication in Security settings.",
      href: "/dashboard/security",
      dedupeKey: "owner-bootstrap",
    });
  }
  return promoted;
}

/** Alert when a sign-in comes from a browser/OS combination we haven't seen on this account. */
export async function onNewSession(session: { id: string; userId: string; userAgent?: string | null }): Promise<void> {
  await safely("new-session", async () => {
    const others = await db.session.findMany({
      where: { userId: session.userId, id: { not: session.id } },
      select: { userAgent: true },
      take: 50,
    });
    if (others.length === 0) return; // first sign-in ever: no alert
    const current = summarizeUserAgent(session.userAgent).label;
    const known = others.some((s) => summarizeUserAgent(s.userAgent).label === current);
    if (known) return;
    await notify({
      userId: session.userId,
      type: "SECURITY_ALERT",
      title: "New sign-in to your account",
      body: `Signed in from ${current}. If this wasn't you, sign out that device and change your password.`,
      href: "/dashboard/security",
      dedupeKey: `new-device:${session.id}`,
    });
  });
}

export async function onPasswordChanged(userId: string, how: "reset" | "change" | "set"): Promise<void> {
  await safely("password", async () => {
    const title =
      how === "set"
        ? "A password was added to your account"
        : how === "reset"
          ? "Your password was reset"
          : "Your password was changed";
    await notify({
      userId,
      type: "SECURITY_ALERT",
      title,
      body: "If you didn't do this, reset your password right away and review your active sessions.",
      href: "/dashboard/security",
    });
  });
}

export async function onTwoFactorChanged(userId: string, enabled: boolean): Promise<void> {
  await safely("2fa", async () => {
    await notify({
      userId,
      type: "SECURITY_ALERT",
      title: enabled ? "Two-factor authentication is on" : "Two-factor authentication was turned off",
      body: enabled
        ? "You'll be asked for a code from your authenticator app when you sign in with your password."
        : "If you didn't do this, turn it back on and change your password.",
      href: "/dashboard/security",
    });
  });
}
