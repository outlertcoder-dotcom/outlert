"use client";

import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

const COOLDOWN = 60;

/** "Check your inbox" screen with a rate-limited resend button. */
export function VerifyEmailPanel() {
  const email = useSearchParams().get("email") ?? "";
  const [cooldown, setCooldown] = useState(COOLDOWN);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  async function resend() {
    setSending(true);
    setMessage(null);
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/auth/verified" });
    setSending(false);
    setCooldown(COOLDOWN);
    setMessage(
      error
        ? { tone: "error", text: authErrorMessage(error) }
        : { tone: "success", text: "If that address needs verifying, a new link is on its way." },
    );
  }

  return (
    <div className="flex flex-col items-center text-center">
      <span className="mb-5 flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        <MailCheck className="size-8" aria-hidden />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">Check your inbox</h1>
      <p className="mt-2 text-muted-foreground">
        We sent a confirmation link
        {email ? (
          <>
            {" "}
            to <strong className="text-foreground">{email}</strong>
          </>
        ) : null}
        . Open it to finish creating your account. The link expires in 1 hour.
      </p>
      {message && (
        <Callout tone={message.tone} className="mt-5 w-full text-left">
          {message.text}
        </Callout>
      )}
      <div className="mt-6 flex w-full flex-col gap-3">
        {email && (
          <Button variant="outline" onClick={resend} disabled={sending || cooldown > 0}>
            {sending && <Loader2 className="animate-spin" aria-hidden />}
            {cooldown > 0 ? `Resend email in ${cooldown}s` : "Resend email"}
          </Button>
        )}
        <Button variant="ghost" asChild>
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">Can&apos;t find it? Check your spam or promotions folder.</p>
    </div>
  );
}
