import { LifeBuoy, Mail, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Contact", alternates: { canonical: "/contact" } };

export default function ContactPage() {
  const email = siteConfig.supportEmail;
  return (
    <>
      <h1>Contact us</h1>
      <p>We&apos;re a small team and read every message. We usually reply within one business day.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <a
          href={`mailto:${email}`}
          className="rounded-lg border bg-card p-5 no-underline shadow-xs transition hover:border-primary/40"
        >
          <Mail className="size-5 text-primary" aria-hidden />
          <p className="mt-3 font-semibold text-foreground">General and account help</p>
          <p className="mt-1 text-sm text-muted-foreground">{email}</p>
        </a>
        <a
          href={`mailto:${email}?subject=Account%20access`}
          className="rounded-lg border bg-card p-5 no-underline shadow-xs transition hover:border-primary/40"
        >
          <LifeBuoy className="size-5 text-primary" aria-hidden />
          <p className="mt-3 font-semibold text-foreground">Locked out?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Lost your 2FA device and backup codes? Email us from your account address.
          </p>
        </a>
        <a
          href={`mailto:${email}?subject=Report%20a%20safety%20issue`}
          className="rounded-lg border bg-card p-5 no-underline shadow-xs transition hover:border-primary/40 sm:col-span-2"
        >
          <ShieldAlert className="size-5 text-destructive" aria-hidden />
          <p className="mt-3 font-semibold text-foreground">Report fraud or a security issue</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Tell us about scams, misleading deals or a vulnerability. Include links and screenshots if you can.
          </p>
        </a>
      </div>
    </>
  );
}
