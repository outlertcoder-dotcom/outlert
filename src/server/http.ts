import "server-only";
import { AppError } from "@/lib/errors";
import { serverEnv } from "@/server/env";

/**
 * CSRF defense for cookie-authenticated JSON endpoints (Route Handlers).
 * Server Actions already get an Origin check from Next.js; Route Handlers don't.
 * Requires the Origin (or, failing that, Referer) to match our public URL.
 */
export function assertSameOrigin(request: Request): void {
  const expected = new URL(serverEnv().BETTER_AUTH_URL).origin;
  const origin = request.headers.get("origin");
  if (origin) {
    if (origin !== expected) throw new AppError("FORBIDDEN", "Cross-site request blocked.");
    return;
  }
  const referer = request.headers.get("referer");
  if (referer && new URL(referer).origin === expected) return;
  throw new AppError("FORBIDDEN", "Cross-site request blocked.");
}

/** Client IP as seen by our platform proxy (Vercel sets x-forwarded-for). */
export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "0.0.0.0";
}
