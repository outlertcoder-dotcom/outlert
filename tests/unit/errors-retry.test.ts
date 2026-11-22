import { describe, expect, it, vi } from "vitest";
import { AppError, toActionError } from "@/lib/errors";
import { isTransientDbError, withRetry } from "@/server/db/retry";
import { resolveDriver } from "@/server/db/client";

describe("AppError", () => {
  it("maps codes to statuses and safe messages", () => {
    const e = new AppError("RATE_LIMITED");
    expect(e.status).toBe(429);
    expect(e.message).toMatch(/Too many requests/);
  });
  it("never leaks unknown errors into action results", () => {
    expect(toActionError(new Error("password=hunter2 at db.ts:12"))).toEqual({
      ok: false,
      code: "INTERNAL",
      message: "Something went wrong on our side. Please try again.",
    });
    const v = toActionError(new AppError("VALIDATION", undefined, { fieldErrors: { title: ["Required"] } }));
    expect(v).toMatchObject({ code: "VALIDATION", fieldErrors: { title: ["Required"] } });
  });
});

describe("withRetry", () => {
  it("retries transient errors then succeeds", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ECONNRESET" }))
      .mockResolvedValue(42);
    await expect(withRetry(fn, { baseDelayMs: 1 })).resolves.toBe(42);
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("does not retry non-transient errors", async () => {
    const fn = vi.fn().mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    await expect(withRetry(fn, { baseDelayMs: 1 })).rejects.toThrow("unique");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("detects nested causes", () => {
    expect(isTransientDbError({ cause: { code: "57P01" } })).toBe(true);
    expect(isTransientDbError(new Error("Connection terminated unexpectedly"))).toBe(true);
  });
});

describe("resolveDriver", () => {
  it("picks neon for neon.tech hosts, pg otherwise, honoring overrides", () => {
    expect(resolveDriver("postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/db")).toBe("neon");
    expect(resolveDriver("postgresql://u:p@localhost:5432/db")).toBe("pg");
    expect(resolveDriver("postgresql://u:p@localhost:5432/db", "neon")).toBe("neon");
  });
});
