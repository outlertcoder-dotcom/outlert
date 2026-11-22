import { NextResponse } from "next/server";
import { logEvent } from "@/server/observability";

/**
 * Receives CSP violation reports (browser-sent, unauthenticated). We log a
 * trimmed, size-capped summary for alerting; nothing is stored.
 */
export async function POST(request: Request) {
  const text = (await request.text().catch(() => "")).slice(0, 8_000);
  try {
    const body = JSON.parse(text) as { "csp-report"?: Record<string, unknown> } | { body?: Record<string, unknown> }[];
    const r = Array.isArray(body) ? body[0]?.body : body["csp-report"];
    if (r) logEvent("warn", "csp.violation", { directive: r["violated-directive"] ?? r.effectiveDirective, blocked: String(r["blocked-uri"] ?? r.blockedURL ?? "").slice(0, 200), page: String(r["document-uri"] ?? r.documentURL ?? "").slice(0, 200) });
  } catch {
    // ignore malformed reports
  }
  return new NextResponse(null, { status: 204 });
}
