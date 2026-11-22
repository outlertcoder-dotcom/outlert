import "server-only";

/**
 * Retry wrapper for IDEMPOTENT READS only. Retries transient connection failures
 * (Neon compute waking up, pooler restarts, network blips) with jittered backoff.
 * Never wrap writes: a retried write can apply twice.
 */
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08000", // connection_exception
  "08003", // connection_does_not_exist
  "08006", // connection_failure
  "P1001", // Prisma: can't reach database
  "P1002", // Prisma: database timeout
  "P1017", // Prisma: server closed the connection
  "P2024", // Prisma: pool timeout
]);

export function isTransientDbError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { code?: unknown; cause?: unknown; message?: unknown };
  if (typeof err.code === "string" && TRANSIENT_CODES.has(err.code)) return true;
  if (
    typeof err.message === "string" &&
    /Connection terminated|socket hang up|WebSocket was closed/i.test(err.message)
  ) {
    return true;
  }
  return err.cause ? isTransientDbError(err.cause) : false;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  { attempts = 3, baseDelayMs = 100 }: { attempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (!isTransientDbError(e) || i === attempts - 1) throw e;
      const delay = baseDelayMs * 2 ** i + Math.floor(Math.random() * baseDelayMs);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}
