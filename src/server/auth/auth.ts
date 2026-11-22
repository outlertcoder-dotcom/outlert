import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { captcha, haveIBeenPwned, lastLoginMethod, twoFactor } from "better-auth/plugins";
import { siteConfig } from "@/config/site";
import { getDb } from "@/server/db/client";
import { integrations, serverEnv } from "@/server/env";
import { mail } from "@/server/mail";
import {
  onNewSession,
  onPasswordChanged,
  onTwoFactorChanged,
  onUserVerified,
} from "@/server/modules/account/lifecycle";
import { consume } from "@/server/ratelimit";

/**
 * Better Auth configuration. Users, sessions, accounts, verification tokens and
 * 2FA secrets live in Postgres through the Prisma adapter.
 *
 * Security posture (see docs/SECURITY.md):
 * - Email/password requires a verified email before sign-in.
 * - Sign-up does not reveal whether an email is registered (synthetic response +
 *   a notice email to the real owner).
 * - Google accounts link to an existing user only when that user's email was
 *   verified locally (blocks pre-registration account takeover).
 * - Optional TOTP 2FA with backup codes; Cloudflare Turnstile on sign-up, sign-in
 *   and password reset when configured (required in production).
 * - Rate limits on an atomic shared store; breached-password check in production.
 *
 * Built lazily so importing this module never requires env at build time.
 */
function createAuth() {
  const env = serverEnv();
  const isProdDeployment = env.APP_ENV === "production";
  const { google, captcha: captchaEnabled } = integrations();

  return betterAuth({
    appName: siteConfig.name,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.BETTER_AUTH_URL],
    database: prismaAdapter(getDb(), { provider: "postgresql" }),

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url, token }) => {
        await mail.passwordReset(user, url, token);
      },
      onPasswordReset: async ({ user }) => {
        await onPasswordChanged(user.id, "reset");
      },
      // Someone tried to register an email that already has an account. The
      // response looks like a normal sign-up; the real owner gets a heads-up.
      onExistingUserSignUp: async ({ user }) => {
        await mail.existingAccountNotice(user);
      },
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
        ...coreFields,
        twoFactorEnabled: false,
        ...additionalFields,
        id,
      }),
    },

    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true, // re-send when an unverified user tries to sign in
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, url, token }) => {
        await mail.verifyEmail(user, url, token);
      },
      afterEmailVerification: async (user) => {
        await onUserVerified(user.id);
      },
    },

    socialProviders: google
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            prompt: "select_account",
          },
        }
      : {},

    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        requireLocalEmailVerified: true,
        allowDifferentEmails: false,
        updateUserInfoOnLink: false,
      },
    },

    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // slide the expiry at most once a day
      freshAge: 60 * 30, // sensitive Better Auth endpoints need a sign-in within 30 min
      // Signed cookie cache for cheap reads. Guards for protected pages bypass it
      // (requireUser), so revoked sessions stop working on the very next request.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },

    user: {
      // Privileged / server-managed columns. `input: false` means a client can never set them.
      additionalFields: {
        platformRole: { type: "string", input: false, defaultValue: "USER", required: false },
        status: { type: "string", input: false, defaultValue: "ACTIVE", required: false },
        locale: { type: "string", input: false, defaultValue: "en-US", required: false },
        timeZone: { type: "string", input: false, required: false },
        countryCode: { type: "string", input: false, defaultValue: "US", required: false },
      },
    },

    rateLimit: {
      enabled: env.NODE_ENV !== "test" && env.DISABLE_RATE_LIMITS !== "1",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 3600, max: 5 },
        "/request-password-reset": { window: 3600, max: 5 },
        "/send-verification-email": { window: 3600, max: 5 },
        "/reset-password": { window: 3600, max: 10 },
        "/two-factor/verify-totp": { window: 300, max: 10 },
        "/two-factor/verify-backup-code": { window: 300, max: 5 },
        "/change-password": { window: 3600, max: 10 },
        "/sign-in/social": { window: 60, max: 10 },
      },
      customStorage: { consume: (key, rule) => consume(`auth:${key}`, rule) },
    },

    advanced: {
      // Secure cookies whenever the public URL is https (prod + preview), plain http only on localhost.
      useSecureCookies: env.BETTER_AUTH_URL.startsWith("https:"),
      cookiePrefix: "outlert",
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },

    // Security alerts for self-service changes made through Better Auth endpoints.
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (isAPIError(ctx.context.returned)) return;
        const userId = ctx.context.session?.user.id;
        if (!userId) return; // e.g. TOTP verification during sign-in (no session yet)
        switch (ctx.path) {
          case "/change-password":
            return onPasswordChanged(userId, "change");
          case "/two-factor/disable":
            return onTwoFactorChanged(userId, false);
          case "/two-factor/verify-totp": {
            // While signed in, a successful TOTP verification completes 2FA setup.
            const user = await getDb().user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } });
            if (user?.twoFactorEnabled) await onTwoFactorChanged(userId, true);
            return;
          }
        }
      }),
    },

    // OAuth and token errors land on a friendly page instead of a raw JSON error.
    onAPIError: { errorURL: "/auth/error" },

    databaseHooks: {
      user: {
        create: {
          // Google sign-ups arrive already verified: onboard them immediately.
          after: async (user) => {
            if (user.emailVerified) await onUserVerified(user.id);
          },
        },
      },
      session: {
        create: {
          // Suspended, banned or deactivated accounts cannot obtain a session.
          before: async (session) => {
            const user = await getDb().user.findUnique({
              where: { id: session.userId },
              select: { status: true, deletedAt: true, suspendedUntil: true },
            });
            const suspendedNow =
              user?.status === "SUSPENDED" && (!user.suspendedUntil || user.suspendedUntil > new Date());
            if (!user || user.deletedAt || user.status === "BANNED" || user.status === "DEACTIVATED" || suspendedNow) {
              throw new APIError("FORBIDDEN", {
                message: "This account can't sign in. Contact support if you think this is a mistake.",
              });
            }
          },
          after: async (session) => {
            await onNewSession(session);
          },
        },
      },
    },

    plugins: [
      twoFactor({
        issuer: siteConfig.name,
        backupCodeOptions: { amount: 10, length: 10 },
        totpOptions: { digits: 6, period: 30 },
        // Signing in on a remembered device skips the code for 30 days.
        trustDeviceMaxAge: 60 * 60 * 24 * 30,
      }),
      lastLoginMethod(),
      ...(captchaEnabled
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: env.TURNSTILE_SECRET_KEY!,
              endpoints: ["/sign-up/email", "/sign-in/email", "/request-password-reset"],
            }),
          ]
        : []),
      // Rejects passwords found in known breaches (k-anonymity API; only a hash prefix leaves the server).
      ...(isProdDeployment ? [haveIBeenPwned()] : []),
      // Must be last: lets Server Actions set auth cookies.
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
const globalForAuth = globalThis as unknown as { __auth?: Auth };

export function getAuth(): Auth {
  if (!globalForAuth.__auth) globalForAuth.__auth = createAuth();
  return globalForAuth.__auth;
}

export type AuthSession = Auth["$Infer"]["Session"];
