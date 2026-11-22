import "server-only";
import { createHash } from "node:crypto";
import { sendEmail } from "./client";
import { NotificationEmail } from "./templates/notification";
import { SimpleEmail } from "./templates/simple";
import { ResetPasswordEmail, resetPasswordText } from "./templates/reset-password";
import { VerifyEmail, verifyEmailText } from "./templates/verify-email";
import { siteConfig } from "@/config/site";

type MailUser = { id: string; email: string; name: string };
const keyFor = (kind: string, userId: string, token: string) =>
  `${kind}/${userId}/${createHash("sha256").update(token).digest("hex").slice(0, 16)}`;

/** Every email the platform sends goes through this object. */
export const mail = {
  verifyEmail(user: MailUser, url: string, token: string) {
    return sendEmail({
      to: user.email,
      subject: `Confirm your email for ${siteConfig.name}`,
      react: VerifyEmail({ name: user.name, url }),
      text: verifyEmailText(user.name, url),
      idempotencyKey: keyFor("verify-email", user.id, token),
      tags: [{ name: "type", value: "verify_email" }],
    });
  },
  passwordReset(user: MailUser, url: string, token: string) {
    return sendEmail({
      to: user.email,
      subject: "Reset your password",
      react: ResetPasswordEmail({ name: user.name, url }),
      text: resetPasswordText(user.name, url),
      idempotencyKey: keyFor("reset-password", user.id, token),
      tags: [{ name: "type", value: "reset_password" }],
    });
  },
  /** Sent instead of revealing "email already registered" on sign-up. */
  existingAccountNotice(user: Pick<MailUser, "email" | "name">) {
    const signIn = new URL("/login", siteConfig.url).toString();
    const reset = new URL("/forgot-password", siteConfig.url).toString();
    const paragraphs = [
      `Hi ${user.name}, someone just tried to create an account on ${siteConfig.name} with this email address. You already have an account, so nothing was changed.`,
      `If that was you, sign in instead. Forgot your password? Reset it here: ${reset}`,
      "If it wasn't you, you can ignore this email.",
    ];
    return sendEmail({
      to: user.email,
      subject: `You already have an account on ${siteConfig.name}`,
      react: SimpleEmail({ title: "You already have an account", paragraphs, cta: { label: "Sign in", url: signIn } }),
      text: paragraphs.join("\n\n") + `\n\nSign in: ${signIn}`,
      tags: [{ name: "type", value: "existing_account" }],
    });
  },
  accountDeleted(email: string, name: string) {
    const paragraphs = [
      `Hi ${name}, your ${siteConfig.name} account has been deleted and you've been signed out everywhere.`,
      "Your personal data will be permanently erased within 30 days. If you didn't request this, reply to this email right away.",
    ];
    return sendEmail({
      to: email,
      subject: `Your ${siteConfig.name} account was deleted`,
      react: SimpleEmail({ title: "Your account was deleted", paragraphs }),
      text: paragraphs.join("\n\n"),
      tags: [{ name: "type", value: "account_deleted" }],
    });
  },
  notification(
    user: Pick<MailUser, "email">,
    n: { id: string; title: string; body?: string | null; href?: string | null },
  ) {
    const url = n.href ? new URL(n.href, siteConfig.url).toString() : null;
    return sendEmail({
      to: user.email,
      subject: n.title,
      react: NotificationEmail({ title: n.title, body: n.body, url }),
      text: [n.title, n.body, url].filter(Boolean).join("\n\n"),
      idempotencyKey: `notification/${n.id}`,
      tags: [{ name: "type", value: "notification" }],
    });
  },
};
