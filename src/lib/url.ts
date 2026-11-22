/**
 * Outbound URL safety. Every seller-supplied URL (deal links, websites, socials)
 * passes through `validateOutboundUrl` before it is stored. The /go redirect only
 * ever uses URLs stored on the deal, so there is no open-redirect parameter.
 * DNS-based private-range checks (SSRF) happen server-side in Phase 6.
 */

const URL_SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "cutt.ly",
  "rebrand.ly",
  "rb.gy",
  "shorturl.at",
  "tiny.cc",
  "s.id",
  "v.gd",
]);

export type UrlCheck =
  | { ok: true; url: string; host: string; warnings: string[] }
  | { ok: false; reason: "INVALID" | "NOT_HTTPS" | "CREDENTIALS" | "IP_LITERAL" | "INTERNAL_HOST" | "TOO_LONG" };

export function validateOutboundUrl(raw: string, opts: { allowHttp?: boolean } = {}): UrlCheck {
  const trimmed = raw.trim();
  if (trimmed.length > 2048) return { ok: false, reason: "TOO_LONG" };
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, reason: "INVALID" };
  }
  if (u.protocol !== "https:" && !(opts.allowHttp && u.protocol === "http:")) {
    return { ok: false, reason: "NOT_HTTPS" };
  }
  if (u.username || u.password) return { ok: false, reason: "CREDENTIALS" };

  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) {
    return { ok: false, reason: "IP_LITERAL" };
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".")
  ) {
    return { ok: false, reason: "INTERNAL_HOST" };
  }

  const warnings: string[] = [];
  if (URL_SHORTENERS.has(host)) warnings.push("URL_SHORTENER");
  if (host.split(".").some((label) => label.startsWith("xn--"))) warnings.push("PUNYCODE_HOST");

  u.hash = "";
  return { ok: true, url: u.toString(), host, warnings };
}

/** Registrable-ish host for grouping ("www.shop.example.com" -> "shop.example.com"). */
export function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/**
 * Validate a same-site relative redirect target such as `?next=/dashboard`.
 * Only absolute paths on this origin are allowed (no "//evil.com", no "/\\evil").
 */
export function safeInternalPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
