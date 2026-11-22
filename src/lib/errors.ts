/**
 * Typed application errors. Services throw AppError; actions and route handlers
 * map them to safe user-facing messages and HTTP status codes. Unknown errors are
 * logged and reported as INTERNAL without leaking details.
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: 401,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INVALID_STATE: 409,
  LAST_OWNER: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

const SAFE_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Please sign in to continue.",
  EMAIL_NOT_VERIFIED: "Please verify your email address first.",
  FORBIDDEN: "You don't have permission to do that.",
  ACCOUNT_SUSPENDED: "Your account is suspended.",
  NOT_FOUND: "We couldn't find that.",
  VALIDATION: "Some fields need attention.",
  CONFLICT: "That already exists.",
  RATE_LIMITED: "Too many requests. Please wait a moment and try again.",
  INVALID_STATE: "That action isn't possible right now.",
  LAST_OWNER: "The platform must always keep at least one active owner.",
  PAYLOAD_TOO_LARGE: "That file is too large.",
  UNSUPPORTED_MEDIA: "That file type isn't supported.",
  SERVICE_UNAVAILABLE: "A service is temporarily unavailable. Please try again.",
  INTERNAL: "Something went wrong on our side. Please try again.",
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  /** Field-level validation messages, safe to show to the user. */
  readonly fieldErrors?: Record<string, string[]>;
  /** Extra data for logs only; never sent to the client. */
  readonly internal?: unknown;

  constructor(
    code: ErrorCode,
    message?: string,
    opts: { fieldErrors?: Record<string, string[]>; internal?: unknown; cause?: unknown } = {},
  ) {
    super(message ?? SAFE_MESSAGES[code], { cause: opts.cause });
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_CODES[code];
    this.fieldErrors = opts.fieldErrors;
    this.internal = opts.internal;
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Shape returned by every Server Action. */
export type ActionResult<T = void> =
  { ok: true; data: T } | { ok: false; code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> };

/** Convert any thrown value into a safe ActionResult (never leaks internals). */
export function toActionError(e: unknown): Extract<ActionResult, { ok: false }> {
  if (isAppError(e)) {
    return { ok: false, code: e.code, message: e.message, fieldErrors: e.fieldErrors };
  }
  return { ok: false, code: "INTERNAL", message: SAFE_MESSAGES.INTERNAL };
}

export function safeMessage(code: ErrorCode): string {
  return SAFE_MESSAGES[code];
}
