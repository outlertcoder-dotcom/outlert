import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAppError } from "@/lib/errors";
import { reportError } from "@/server/observability";

/**
 * Uniform JSON error for route handlers: AppError → its status; Zod/bad JSON → 422; else 500.
 * Unexpected errors are reported (structured log + optional webhook). Pass `context` (e.g. the
 * upload step) to also report AppErrors with a 5xx status, such as storage being unavailable.
 * Context must never contain PII or user-supplied file names.
 */
export function jsonError(e: unknown, where: string, context?: Record<string, unknown>) {
  if (e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({ error: "VALIDATION", message: "Invalid request." }, { status: 422 });
  if (isAppError(e)) {
    if (e.status >= 500 && context) void reportError(e, { path: where, ...context });
    return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
  }
  void reportError(e, { path: where, ...context });
  return NextResponse.json({ error: "INTERNAL", message: "Something went wrong." }, { status: 500 });
}
