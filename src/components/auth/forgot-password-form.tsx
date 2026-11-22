"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { captchaHeaders, Turnstile, TURNSTILE_SITE_KEY } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { forgotPasswordSchema } from "@/lib/validation/auth";

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setCaptcha(t), []);
  const form = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setFormError(null);
    if (TURNSTILE_SITE_KEY && !captcha) return setFormError("Please complete the security check.");
    const { error } = await authClient.requestPasswordReset(
      { email, redirectTo: "/reset-password" },
      { headers: captchaHeaders(captcha) },
    );
    // Only rate-limit / captcha problems are shown; "no such account" never is.
    if (error && (error.status === 429 || error.code === "MISSING_RESPONSE" || error.code === "VERIFICATION_FAILED")) {
      return setFormError(authErrorMessage(error));
    }
    setSentTo(email);
  });

  if (sentTo) {
    return (
      <div className="flex flex-col items-center text-center">
        <span className="mb-5 flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
          <MailCheck className="size-8" aria-hidden />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">Check your inbox</h1>
        <p className="mt-2 text-muted-foreground">
          If an account exists for <strong className="text-foreground">{sentTo}</strong>, you&apos;ll get a link to
          reset your password. It expires in 1 hour.
        </p>
        <Button variant="ghost" className="mt-6" asChild>
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError && <Callout tone="error">{formError}</Callout>}
      <Field id="email" label="Email" error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          aria-invalid={!!errors.email}
          aria-describedby={describedBy("email", errors.email?.message)}
          {...form.register("email")}
        />
      </Field>
      <Turnstile action="reset" onToken={onToken} />
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Send reset link
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
