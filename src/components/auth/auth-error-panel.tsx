"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

const MESSAGES: Record<string, { title: string; body: string }> = {
  account_not_linked: {
    title: "Verify your email first",
    body: "An Outlert account with this email exists but hasn't been verified. Sign in with your password (we'll resend the link), verify, and then Google sign-in will work too.",
  },
  access_denied: {
    title: "Sign-in was cancelled",
    body: "You cancelled the Google sign-in. You can try again any time.",
  },
  unable_to_create_user: {
    title: "We couldn't create your account",
    body: "Please try again, or sign up with email and password.",
  },
  email_not_found: {
    title: "Google didn't share an email",
    body: "Allow Outlert to see your email address in the Google prompt, or sign up with email.",
  },
  state_mismatch: {
    title: "Your sign-in expired",
    body: "That sign-in took too long or was opened in another browser. Please start again.",
  },
  please_restart_the_process: { title: "Your sign-in expired", body: "Please start again." },
};

export function AuthErrorPanel() {
  const code = (useSearchParams().get("error") ?? "").toLowerCase();
  const m = MESSAGES[code] ?? {
    title: "Sign-in didn't complete",
    body: "Something went wrong while signing you in. Please try again.",
  };
  return (
    <div className="flex flex-col items-center text-center">
      <span className="mb-5 flex size-16 items-center justify-center rounded-full bg-warning/12">
        <AlertTriangle className="size-8 text-warning" aria-hidden />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">{m.title}</h1>
      <p className="mt-2 text-muted-foreground">{m.body}</p>
      <Button className="mt-6 w-full" size="lg" asChild>
        <Link href="/login">Back to sign in</Link>
      </Button>
    </div>
  );
}
