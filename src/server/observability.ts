import "server-only";

/*
 * Structured logging + error reporting (Phase 10). Logs are single-line JSON so
 * Vercel log drains (Axiom, Datadog, Better Stack…) can index them. If
 * ERROR_WEBHOOK_URL is set, errors are also POSTed there (Slack/Discord-style
 * incoming webhook) with a short summary — never request bodies, cookies or PII.
 */

type Level = "info" | "warn" | "error";

export function logEvent(level: Level, event: string, data: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), env: process.env.APP_ENV ?? "development", ...data });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

const recent = new Map<string, number>();

/** Report an unexpected error. Rate-limited per message to one webhook post every 5 minutes. */
export async function reportError(error: unknown, context: Record<string, unknown> = {}) {
  const e = error instanceof Error ? error : new Error(String(error));
  const digest = (error as { digest?: string })?.digest;
  logEvent("error", "app.error", { name: e.name, message: e.message.slice(0, 500), digest, stack: e.stack?.split("\n").slice(0, 6).join(" | "), ...context });
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  const key = `${e.name}:${e.message.slice(0, 80)}`;
  const last = recent.get(key) ?? 0;
  if (Date.now() - last < 5 * 60_000) return;
  recent.set(key, Date.now());
  if (recent.size > 500) recent.clear();
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: `🔴 Outlert ${process.env.APP_ENV ?? ""} error: ${e.name}: ${e.message.slice(0, 300)}${digest ? ` (ref ${digest})` : ""}${context.path ? ` at ${String(context.path)}` : ""}` }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // never let reporting break the request
  }
}
