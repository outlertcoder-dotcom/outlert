"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { describedBy, Field } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { resetPasswordSchema } from "@/lib/validation/auth";

export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const linkError = params.get("error");
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  if (!token || linkError) {
    return (
      <div className="flex flex-col gap-5">
        <Callout tone="error" title="This reset link didn't work">
          It may have expired or already been used. Request a new one.
        </Callout>
        <Button asChild size="lg">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setFormError(null);
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    if (error) return setFormError(authErrorMessage(error));
    router.replace("/login?reset=1");
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError && <Callout tone="error">{formError}</Callout>}
      <Field id="password" label="New password" error={errors.password?.message} hint="At least 10 characters.">
        <Controller
          control={form.control}
          name="password"
          render={({ field }) => (
            <PasswordInput
              id="password"
              autoComplete="new-password"
              autoFocus
              showStrength
              aria-invalid={!!errors.password}
              aria-describedby={describedBy("password", errors.password?.message, true)}
              {...field}
            />
          )}
        />
      </Field>
      <Field id="confirm" label="Confirm new password" error={errors.confirm?.message}>
        <Controller
          control={form.control}
          name="confirm"
          render={({ field }) => (
            <PasswordInput
              id="confirm"
              autoComplete="new-password"
              aria-invalid={!!errors.confirm}
              aria-describedby={describedBy("confirm", errors.confirm?.message)}
              {...field}
            />
          )}
        />
      </Field>
      <p className="text-xs text-muted-foreground">For your security, this signs you out on every device.</p>
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Update password
      </Button>
    </form>
  );
}
