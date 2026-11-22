"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { GoogleButton } from "@/components/auth/google-button";
import { OrDivider } from "@/components/auth/auth-header";
import { PasswordInput } from "@/components/auth/password-input";
import { captchaHeaders, Turnstile, TURNSTILE_SITE_KEY } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeInternalPath } from "@/lib/url";
import { signInSchema, type SignInInput } from "@/lib/validation/auth";

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeInternalPath(params.get("next"), "/dashboard");
  const [formError, setFormError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const onToken = useCallback((t: string | null) => setCaptcha(t), []);

  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    setUnverified(null);
    if (TURNSTILE_SITE_KEY && !captcha) return setFormError("Please complete the security check.");
    const { error } = await authClient.signIn.email(
      { email: values.email, password: values.password, rememberMe: values.rememberMe, callbackURL: next },
      { headers: captchaHeaders(captcha) },
    );
    if (error) {
      setCaptchaReset((n) => n + 1);
      if (error.code === "EMAIL_NOT_VERIFIED") return setUnverified(values.email);
      form.setValue("password", "");
      return setFormError(authErrorMessage(error));
    }
    // With 2FA enabled the client plugin redirects to /login/two-factor instead.
    router.replace(next);
    router.refresh();
  });

  return (
    <div>
      {params.get("reset") === "1" && (
        <Callout tone="success" className="mb-5" title="Password updated">
          Sign in with your new password.
        </Callout>
      )}
      {params.get("deleted") === "1" && (
        <Callout tone="info" className="mb-5" title="Your account was deleted">
          Thanks for being part of the community.
        </Callout>
      )}
      {googleEnabled && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {formError && <Callout tone="error">{formError}</Callout>}
        {unverified && (
          <Callout tone="warning" title="Verify your email to continue">
            <span className="inline-flex items-center gap-1.5">
              <MailCheck className="size-4" aria-hidden /> We sent a new link to {unverified}.
            </span>
          </Callout>
        )}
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
        <Field
          id="password"
          label="Password"
          error={errors.password?.message}
          labelAction={
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          }
        >
          <Controller
            control={form.control}
            name="password"
            render={({ field }) => (
              <PasswordInput
                id="password"
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                aria-describedby={describedBy("password", errors.password?.message)}
                {...field}
              />
            )}
          />
        </Field>
        <div className="flex items-center gap-2.5">
          <Controller
            control={form.control}
            name="rememberMe"
            render={({ field }) => (
              <Checkbox id="rememberMe" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
            )}
          />
          <Label htmlFor="rememberMe" className="font-normal">
            Keep me signed in
          </Label>
        </div>
        <Turnstile action="sign-in" onToken={onToken} resetKey={captchaReset} />
        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to Outlert?{" "}
        <Link
          href={`/signup${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-primary hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
