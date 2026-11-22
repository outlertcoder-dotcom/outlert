import "server-only";
import type { ReactElement } from "react";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";
import { AppError } from "@/lib/errors";
import { integrations, serverEnv } from "@/server/env";

/**
 * Transactional email through Resend.
 * - Production: RESEND_API_KEY is required (enforced by env validation).
 * - Development/test without a key: the email is logged to the server console
 *   (subject + recipients + text), so verification links can be clicked locally.
 */
export type OutgoingEmail = {
  to: string | string[];
  subject: string;
  react: ReactElement;
  /** Plain-text alternative (always provide one for deliverability). */
  text: string;
  /** Resend idempotency key, e.g. `verify-email/<userId>/<token-hash>`. */
  idempotencyKey?: string;
  tags?: { name: string; value: string }[];
};

let resend: Resend | null | undefined;
function getResend(): Resend | null {
  if (resend !== undefined) return resend;
  resend = integrations().email ? new Resend(serverEnv().RESEND_API_KEY) : null;
  return resend;
}

/** In-memory outbox used in tests and in dev when Resend isn't configured. */
export const devOutbox: { to: string[]; subject: string; text: string; at: Date }[] = [];

export async function sendEmail(email: OutgoingEmail): Promise<{ id: string | null }> {
  const env = serverEnv();
  const to = Array.isArray(email.to) ? email.to : [email.to];
  const client = getResend();

  if (!client) {
    devOutbox.push({ to, subject: email.subject, text: email.text, at: new Date() });
    if (devOutbox.length > 50) devOutbox.shift();
    if (env.MAIL_DEV_DIR) {
      // Test/dev capture: one JSON file per email (never enabled in production, see env.ts).
      await mkdir(env.MAIL_DEV_DIR, { recursive: true });
      const file = path.join(env.MAIL_DEV_DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
      await writeFile(
        file,
        JSON.stringify({ to, subject: email.subject, text: email.text, at: new Date().toISOString() }),
      );
    }
    if (env.NODE_ENV !== "test") {
      console.info(`\n[mail:dev] To: ${to.join(", ")}\n[mail:dev] Subject: ${email.subject}\n${email.text}\n`);
    }
    return { id: null };
  }

  const { data, error } = await client.emails.send(
    {
      from: env.EMAIL_FROM,
      to,
      subject: email.subject,
      react: email.react,
      text: email.text,
      replyTo: env.EMAIL_REPLY_TO,
      tags: email.tags,
    },
    email.idempotencyKey ? { idempotencyKey: email.idempotencyKey } : undefined,
  );
  if (error) {
    throw new AppError("SERVICE_UNAVAILABLE", "We couldn't send the email. Please try again.", {
      internal: { provider: "resend", error },
    });
  }
  return { id: data?.id ?? null };
}
