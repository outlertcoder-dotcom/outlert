import "server-only";
import { decryptWith, deriveKey, encryptWith } from "@/lib/crypto-core";
import { serverEnv } from "@/server/env";

/*
 * Field-level encryption for values we must read back (business registration
 * numbers). AES-256-GCM, random 96-bit IV. Key: DATA_ENCRYPTION_KEY (required in
 * production); development derives one from BETTER_AUTH_SECRET with HKDF.
 * Format: "v1:<iv>:<tag>:<ciphertext>" (base64url).
 */
const key = () => deriveKey(serverEnv().DATA_ENCRYPTION_KEY, serverEnv().BETTER_AUTH_SECRET);

export const encryptField = (plain: string) => encryptWith(key(), plain);
export const decryptField = (value: string) => decryptWith(key(), value);

/** "•••• 4821" for lists; the full value is shown only on request (audited). */
export function maskTail(s: string, keep = 4) {
  const t = s.replace(/\s+/g, "");
  return t.length <= keep ? "••••" : `•••• ${t.slice(-keep)}`;
}
