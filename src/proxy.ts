import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * OPTIMISTIC redirect only: if there's no session cookie at all, send the
 * visitor to /login instead of rendering a protected page that will fail.
 * This is NOT authorization. Every protected page/action/handler calls the
 * guards in src/server/auth/guards.ts, which validate the session and role.
 */
const PROTECTED_PREFIXES = ["/dashboard", "/business", "/admin", "/owner"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const needsSession = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!needsSession) return NextResponse.next();

  const hasCookie = Boolean(getSessionCookie(request, { cookiePrefix: "outlert" }));
  if (hasCookie) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/dashboard/:path*", "/business/:path*", "/admin/:path*", "/owner/:path*"],
};
