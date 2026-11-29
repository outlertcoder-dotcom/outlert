import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const mediaOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_MEDIA_BASE_URL ? new URL(process.env.NEXT_PUBLIC_MEDIA_BASE_URL).origin : "";
  } catch {
    return "";
  }
})();

/**
 * Map tiles for the seller location pin (Leaflet). Default: OpenStreetMap standard tiles. A
 * "{s}" subdomain template becomes a wildcard host (CSP can't express "a|b|c").
 */
const tileOrigin = (() => {
  const url = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  try {
    const u = new URL(url.replace(/\{s\}/, "__sub__").replace(/\{[a-z]+\}/g, "0"));
    return `${u.protocol}//${u.host.replace("__sub__", "*")}`;
  } catch {
    return "";
  }
})();

/**
 * Content-Security-Policy (Phase 10). Pages are partially prerendered, so a
 * per-request nonce would force every page to render dynamically; instead the
 * policy allows Next's inline bootstrap scripts but locks down everything an
 * injected script would need to do damage: no plugins, no <base> hijack, no
 * framing, forms only to us, and network calls only to our origin, R2 uploads
 * and Turnstile. Violations are reported to /api/csp-report.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://lh3.googleusercontent.com ${mediaOrigin} ${tileOrigin}`.replace(/\s+/g, " ").trim(),
  "font-src 'self'",
  `connect-src 'self' https://*.r2.cloudflarestorage.com https://challenges.cloudflare.com ${mediaOrigin}`.trim(),
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
  "report-uri /api/csp-report",
].join("; ");

/** Security headers on every response. */
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const mediaHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_MEDIA_BASE_URL ? new URL(process.env.NEXT_PUBLIC_MEDIA_BASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Images are pre-processed into fixed WebP variants on R2 (Phase 6), so
    // Next's optimizer only needs to know the media host.
    remotePatterns: mediaHost ? [{ protocol: "https", hostname: mediaHost }] : [],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
