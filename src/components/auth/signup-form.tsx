"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { OrDivider } from "@/components/auth/auth-header";
import { GoogleButton } from "@/components/auth/google-button";
import { PasswordInput } from "@/components/auth/password-input";
import { captchaHeaders, Turnstile, TURNSTILE_SITE_KEY } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeInternalPath } from "@/lib/url";
import { signUpSchema, type SignUpInput } from "@/lib/validation/auth";

export function SignupForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeInternalPath(params.get("next"), "/dashboard?welcome=1");
  const [formError, setFormError] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const onToken = useCallback((t: string | null) => setCaptcha(t), []);

  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "", acceptTerms: false as unknown as true },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    if (TURNSTILE_SITE_KEY && !captcha) return setFormError("Please complete the security check.");
    const { error } = await authClient.signUp.email(
      // The verification link signs the user in and lands on /auth/verified.
      {
        name: values.name,
        email: values.email,
        password: values.password,
        callbackURL: `/auth/verified?next=${encodeURIComponent(next)}`,
      },
      { headers: captchaHeaders(captcha) },
    );
    if (error) {
      setCaptchaReset((n) => n + 1);
      if (error.code === "PASSWORD_COMPROMISED") form.setError("password", { message: authErrorMessage(error) });
      return setFormError(authErrorMessage(error));
    }
    // Same screen whether or not the email already existed (no account enumeration).
    router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
  });

  return (
    <div>
      {googleEnabled && (
        <>
          <GoogleButton next={next} mode="signup" />
          <OrDivider />
        </>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {formError && <Callout tone="error">{formError}</Callout>}
        <Field id="name" label="Your name" error={errors.name?.message}>
          <Input
            id="name"
            autoComplete="name"
            autoFocus
            aria-invalid={!!errors.name}
            aria-describedby={describedBy("name", errors.name?.message)}
            {...form.register("name")}
          />
        </Field>
        <Field id="email" label="Email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={!!errors.email}
            aria-describedby={describedBy("email", errors.email?.message)}
            {...form.register("email")}
          />
        </Field>
        <Field
          id="password"
          label="Password"
          error={errors.password?.message}
          hint="At least 10 characters. A short phrase is easy to remember and hard to guess."
        >
          <Controller
            control={form.control}
            name="password"
            render={({ field }) => (
              <PasswordInput
                id="password"
                autoComplete="new-password"
                showStrength
                aria-invalid={!!errors.password}
                aria-describedby={describedBy("password", errors.password?.message, true)}
                {...field}
              />
            )}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2.5">
            <Controller
              control={form.control}
              name="acceptTerms"
              render={({ field }) => (
                <Checkbox
                  id="acceptTerms"
                  className="mt-0.5"
                  checked={field.value === true}
                  onCheckedChange={(v) => field.onChange(v === true)}
                  aria-invalid={!!errors.acceptTerms}
                  aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
                />
              )}
            />
            {/* Links sit outside the label so clicking one never toggles the checkbox or opens two tabs. */}
            <div className="text-sm leading-snug text-muted-foreground">
              <label htmlFor="acceptTerms">I agree to the Terms and Privacy Policy.</label>{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                Terms<span className="sr-only"> (opens in a new tab)</span>
              </a>{" "}
              ·{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                Privacy<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
          {errors.acceptTerms && (
            <p id="acceptTerms-error" role="alert" className="text-xs font-medium text-destructive">
              {errors.acceptTerms.message}
            </p>
          )}
        </div>
        <Turnstile action="sign-up" onToken={onToken} resetKey={captchaReset} />
        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
