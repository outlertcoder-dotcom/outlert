/**
 * Maps Better Auth error codes to friendly, non-enumerating messages.
 * Unknown codes fall back to a generic message (never the raw server text).
 */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match. Check them and try again.",
  INVALID_PASSWORD: "That password isn't correct.",
  EMAIL_NOT_VERIFIED: "Please verify your email first. We've sent you a new link.",
  USER_ALREADY_EXISTS: "Check your inbox to continue.",
  PASSWORD_TOO_SHORT: "Use at least 10 characters.",
  PASSWORD_TOO_LONG: "Use at most 128 characters.",
  PASSWORD_COMPROMISED: "That password has appeared in a data breach. Please choose a different one.",
  INVALID_TOKEN: "This link is invalid or has expired. Request a new one.",
  TOKEN_EXPIRED: "This link has expired. Request a new one.",
  INVALID_TWO_FACTOR_AUTHENTICATION: "That code isn't right. Check your authenticator app and try again.",
  INVALID_CODE: "That code isn't right. Check your authenticator app and try again.",
  INVALID_BACKUP_CODE: "That backup code isn't valid or was already used.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Too many attempts. Wait a few minutes and try again.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "This account signs in with Google. Use “Continue with Google”.",
  SESSION_EXPIRED: "Your session expired. Please sign in again.",
  MISSING_RESPONSE: "Please complete the security check.",
  VERIFICATION_FAILED: "The security check failed. Please try again.",
  FORBIDDEN: "This account can't sign in. Contact support if you think this is a mistake.",
};

export function authErrorMessage(
  error: { code?: string; status?: number; message?: string } | null | undefined,
): string {
  if (!error) return "Something went wrong. Please try again.";
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code]!;
  if (error.status === 403 && /can't sign in/i.test(error.message ?? "")) return MESSAGES.FORBIDDEN!;
  return "Something went wrong. Please try again.";
}
