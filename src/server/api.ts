import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAppError } from "@/lib/errors";

/** Uniform JSON error for route handlers: AppError → its status; Zod/bad JSON → 422; else 500 (logged). */
export function jsonError(e: unknown, where: string) {
  if (e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({ error: "VALIDATION", message: "Invalid request." }, { status: 422 });
  if (isAppError(e)) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
  console.error(`[${where}]`, e);
  return NextResponse.json({ error: "INTERNAL", message: "Something went wrong." }, { status: 500 });
}
