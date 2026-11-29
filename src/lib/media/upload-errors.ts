/**
 * Human messages for upload failures, shown by the browser uploader. Pure (unit-tested).
 * The three steps are: sign (our API) → put (straight to storage) → complete (our API).
 */
export type UploadStep = "sign" | "put" | "complete";
export type UploadFailure = {
  step: UploadStep;
  /** HTTP status; 0 = the request never got a response (network error, CORS block). */
  status: number;
  code?: string;
  message?: string;
  /** navigator.onLine at the time of failure. */
  online?: boolean;
  /** The PUT went to another origin (R2), so a network-level failure is almost always CORS. */
  crossOrigin?: boolean;
};

export const UPLOAD_MESSAGES = {
  unavailable: "Image uploads are temporarily unavailable.",
  serverError: "Uploads aren't available right now — we've been notified.",
  cors: "Upload blocked by storage settings (CORS).",
  offline: "You're offline. Check your connection and try again.",
  unreachable: "Couldn't reach Outlert. Check your connection and try again.",
  type: "Use a JPG, PNG or WebP image.",
  heic: "This photo is in HEIC format. Use a JPG, PNG or WebP image (on iPhone: Settings → Camera → Formats → Most Compatible).",
  unreadable: "We couldn't read that image. Try another file.",
  signedOut: "Your session ended. Sign in again, then retry the upload.",
} as const;

export const tooLarge = (maxMb: number) => `That file is over ${maxMb} MB.`;

export function describeUploadFailure(f: UploadFailure): string {
  if (f.online === false) return UPLOAD_MESSAGES.offline;
  if (f.step === "put") {
    if (f.status === 0) return f.crossOrigin ? UPLOAD_MESSAGES.cors : UPLOAD_MESSAGES.unreachable;
    if (f.message) return f.message; // the local driver answers with our JSON errors
    if (f.status === 403) return "The upload link expired or was rejected. Try again.";
    if (f.status === 413) return "That file is too large for the storage service.";
    return `The storage service rejected the upload (error ${f.status}). Try again.`;
  }
  if (f.status === 0) return UPLOAD_MESSAGES.unreachable;
  if (f.status === 401) return UPLOAD_MESSAGES.signedOut;
  if (f.status === 503 || f.code === "SERVICE_UNAVAILABLE") return f.message || UPLOAD_MESSAGES.unavailable;
  if (f.status >= 500) return UPLOAD_MESSAGES.serverError;
  if (f.status === 415 || f.code === "UNSUPPORTED_MEDIA") return f.message || UPLOAD_MESSAGES.type;
  if (f.message) return f.message;
  return f.step === "sign" ? "Couldn't start the upload. Try again." : "We couldn't process that image. Try another file.";
}

/** Reads `{ error, message }` from one of our JSON error responses; tolerates HTML/empty bodies. */
export async function readJsonError(res: Response): Promise<{ code?: string; message?: string }> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown };
    return { code: typeof body.error === "string" ? body.error : undefined, message: typeof body.message === "string" ? body.message : undefined };
  } catch {
    return {};
  }
}
