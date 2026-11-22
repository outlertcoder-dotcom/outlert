"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { safeInternalPath } from "@/lib/url";
import { backupCodeSchema, totpCodeSchema } from "@/lib/validation/auth";
import type { z } from "zod";

export function TwoFactorForm() {
  const router = useRouter();
  const next = safeInternalPath(useSearchParams().get("next"), "/dashboard");
  const [mode, setMode] = useState<"totp" | "backup">("totp");
  const [error, setError] = useState<string | null>(null);

  const totp = useForm<z.infer<typeof totpCodeSchema>>({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: "", trustDevice: false },
  });
  const backup = useForm<z.infer<typeof backupCodeSchema>>({
    resolver: zodResolver(backupCodeSchema),
    defaultValues: { code: "" },
  });

  const done = () => {
    router.replace(next);
    router.refresh();
  };

  const submitTotp = totp.handleSubmit(async ({ code, trustDevice }) => {
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (error) {
      totp.setValue("code", "");
      return setError(authErrorMessage(error));
    }
    done();
  });

  const submitBackup = backup.handleSubmit(async ({ code }) => {
    setError(null);
    const { error } = await authClient.twoFactor.verifyBackupCode({ code, trustDevice: false });
    if (error) return setError(authErrorMessage(error));
    done();
  });

  return (
    <div className="flex flex-col gap-5">
      {error && <Callout tone="error">{error}</Callout>}
      {mode === "totp" ? (
        <form onSubmit={submitTotp} noValidate className="flex flex-col gap-5">
          <Field
            id="code"
            label="Authentication code"
            error={totp.formState.errors.code?.message}
            hint="Open your authenticator app and enter the 6-digit code."
          >
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              autoFocus
              placeholder="123456"
              className="tabular text-center text-2xl tracking-[0.5em]"
              aria-invalid={!!totp.formState.errors.code}
              aria-describedby={describedBy("code", totp.formState.errors.code?.message, true)}
              {...totp.register("code")}
            />
          </Field>
          <div className="flex items-center gap-2.5">
            <Controller
              control={totp.control}
              name="trustDevice"
              render={({ field }) => (
                <Checkbox id="trust" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              )}
            />
            <Label htmlFor="trust" className="font-normal">
              Trust this device for 30 days
            </Label>
          </div>
          <Button type="submit" size="lg" disabled={totp.formState.isSubmitting}>
            {totp.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
            Verify
          </Button>
          <Button type="button" variant="ghost" onClick={() => (setError(null), setMode("backup"))}>
            <KeyRound /> Use a backup code instead
          </Button>
        </form>
      ) : (
        <form onSubmit={submitBackup} noValidate className="flex flex-col gap-5">
          <Field
            id="backup"
            label="Backup code"
            error={backup.formState.errors.code?.message}
            hint="Each backup code works once."
          >
            <Input
              id="backup"
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoFocus
              className="font-mono tracking-wider"
              aria-invalid={!!backup.formState.errors.code}
              aria-describedby={describedBy("backup", backup.formState.errors.code?.message, true)}
              {...backup.register("code")}
            />
          </Field>
          <Button type="submit" size="lg" disabled={backup.formState.isSubmitting}>
            {backup.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
            Verify backup code
          </Button>
          <Button type="button" variant="ghost" onClick={() => (setError(null), setMode("totp"))}>
            <Smartphone /> Use authenticator app
          </Button>
        </form>
      )}
      <p className="text-center text-sm text-muted-foreground">
        Lost access to both?{" "}
        <Link href="/contact" className="font-medium text-primary hover:underline">
          Contact support
        </Link>
      </p>
    </div>
  );
}
