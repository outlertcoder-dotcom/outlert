import "server-only";
import { z } from "zod";

/**
 * Server-side environment, validated with Zod on first access.
 * Never import this from a Client Component ("server-only" makes that a build error).
 * Full documentation: docs/ENVIRONMENT_VARIABLES.md
 */
const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /**
     * Deployment tier. NODE_ENV is always "production" in any `next build`, so it
     * can't tell a real production deploy from a local/CI build. APP_ENV can.
     * Defaults to VERCEL_ENV on Vercel, else "development".
     */
    APP_ENV: z.enum(["development", "preview", "production"]).default("development"),

    // Database (Neon). Pooled for the app, direct (unpooled) for the Prisma CLI.
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DATABASE_URL_UNPOOLED: optionalString,
    /** "neon" = WebSocket driver (Neon), "pg" = TCP driver (local Postgres, Docker, RDS). Auto-detected when unset. */
    DATABASE_DRIVER: z.enum(["neon", "pg"]).optional(),

    // Better Auth
    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.url(),

    // Google OAuth (Sign in with Google)
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,

    // Cloudflare Turnstile (bot protection on sign-up / sign-in / reset)
    TURNSTILE_SECRET_KEY: optionalString,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalString,

    // Email (Resend)
    RESEND_API_KEY: optionalString,
    EMAIL_FROM: z.string().default("Outlert <no-reply@example.com>"),
    EMAIL_REPLY_TO: optionalString,

    // Cloudflare R2 (S3-compatible)
    R2_ACCOUNT_ID: optionalString,
    R2_ACCESS_KEY_ID: optionalString,
    R2_SECRET_ACCESS_KEY: optionalString,
    R2_BUCKET_INCOMING: z.string().default("outlert-media-incoming"),
    R2_BUCKET_PUBLIC: z.string().default("outlert-media-public"),
    R2_BUCKET_PRIVATE: z.string().default("outlert-private-docs"),

    // Rate limiting (Upstash Redis). Falls back to in-memory outside production.
    UPSTASH_REDIS_REST_URL: optionalString,
    UPSTASH_REDIS_REST_TOKEN: optionalString,

    // Jobs and security
    CRON_SECRET: optionalString,
    ANALYTICS_HMAC_SECRET: optionalString,
    DATA_ENCRYPTION_KEY: optionalString,
    /** Optional Slack/Discord-style incoming webhook for error alerts. */
    ERROR_WEBHOOK_URL: optionalString,

    // Test-only switches (rejected when APP_ENV=production)
    /** Write dev emails as JSON files here so E2E tests can open links. */
    MAIL_DEV_DIR: optionalString,
    /** Dev/preview without R2: uploads are stored on local disk here and served from /media. */
    STORAGE_LOCAL_DIR: z.string().default(".storage"),
    /** "1" disables rate limits for automated test runs. */
    DISABLE_RATE_LIMITS: z.enum(["0", "1"]).optional(),

    // Owner bootstrap (seed only)
    OWNER_EMAIL: optionalString,
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== "production") return;
    const required: (keyof typeof env)[] = [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "TURNSTILE_SECRET_KEY",
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
      "RESEND_API_KEY",
      "R2_ACCOUNT_ID",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
      "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "CRON_SECRET",
      "ANALYTICS_HMAC_SECRET",
      "DATA_ENCRYPTION_KEY",
    ];
    for (const key of ["MAIL_DEV_DIR", "DISABLE_RATE_LIMITS"] as const) {
      if (env[key] && env[key] !== "0") {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} is a test-only setting and must not be set in production`,
        });
      }
    }
    for (const key of required) {
      if (!env[key]) {
        ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production` });
      }
    }
  });

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

/** Validated server env. Throws a readable error listing every missing/invalid variable. */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse({
    ...process.env,
    APP_ENV: process.env.APP_ENV || process.env.VERCEL_ENV || undefined,
  });
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}\nSee docs/ENVIRONMENT_VARIABLES.md`);
  }
  cached = parsed.data;
  return cached;
}

export function isProductionDeployment(): boolean {
  return serverEnv().APP_ENV === "production";
}

/** Feature availability derived from env, used by health checks and graceful fallbacks. */
export function integrations() {
  const env = serverEnv();
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    captcha: Boolean(env.TURNSTILE_SECRET_KEY && env.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
    email: Boolean(env.RESEND_API_KEY),
    storage: Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY),
    redis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
  };
}

/** Test helper: reset the memoized env after mutating process.env. */
export function __resetEnvCacheForTests() {
  cached = undefined;
}
