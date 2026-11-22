import "server-only";
import type { z } from "zod";
import { AppError, toActionError, type ActionResult } from "@/lib/errors";

/**
 * Standard Server Action wrapper: validates input with Zod, runs the handler,
 * and converts every failure into a safe ActionResult (no stack traces, no raw
 * DB messages). Unknown errors are logged server-side.
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_form";
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return toActionError(new AppError("VALIDATION", undefined, { fieldErrors }));
  }
  try {
    return { ok: true, data: await handler(parsed.data) };
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[action]", e);
    return toActionError(e);
  }
}
