import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/server/db/client";
import { integrations } from "@/server/env";
import { checkStorage } from "@/server/storage/r2";

/**
 * GET /api/health — liveness + dependency check for uptime monitors and deploy smoke tests.
 * Returns 200 when the database is reachable, 503 otherwise. Reveals no secrets or versions.
 */
export async function GET() {
  await connection(); // always run at request time, never prerendered
  const started = Date.now();
  let database: "ok" | "error" = "error";
  try {
    await db.$queryRaw`SELECT 1`;
    database = "ok";
  } catch (e) {
    console.error("[health] database check failed", e);
  }
  const storage = await checkStorage();
  const { email, redis } = integrations();
  const body = {
    status: database === "ok" ? "ok" : "degraded",
    checks: {
      database,
      storage,
      email: email ? "configured" : "not_configured",
      rateLimitStore: redis ? "redis" : "memory",
    },
    latencyMs: Date.now() - started,
  };
  return NextResponse.json(body, { status: database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
