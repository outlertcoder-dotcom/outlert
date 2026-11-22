"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { describedBy, Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { changePasswordSchema, setPasswordSchema } from "@/lib/validation/auth";
import { setPasswordAction } from "@/server/modules/account/actions";

export function ChangePasswordForm() {
  const router = useRouter();
  const form = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "", signOutOthers: true },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    const { error } = await authClient.changePassword({
      currentPassword: v.currentPassword,
      newPassword: v.newPassword,
      revokeOtherSessions: v.signOutOthers,
    });
    if (error) {
      if (error.code === "INVALID_PASSWORD")
        return form.setError("currentPassword", { message: "That password isn't correct" });
      return toast.error(authErrorMessage(error));
    }
    form.reset();
    toast.success(v.signOutOthers ? "Password changed. Other devices were signed out." : "Password changed");
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-5">
      {(["currentPassword", "newPassword", "confirm"] as const).map((name) => (
        <Field
          key={name}
          id={name}
          label={
            name === "currentPassword"
              ? "Current password"
              : name === "newPassword"
                ? "New password"
                : "Confirm new password"
          }
          error={errors[name]?.message}
        >
          <Controller
            control={form.control}
            name={name}
            render={({ field }) => (
              <PasswordInput
                id={name}
                autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
                showStrength={name === "newPassword"}
                aria-invalid={!!errors[name]}
                aria-describedby={describedBy(name, errors[name]?.message)}
                {...field}
              />
            )}
          />
        </Field>
      ))}
      <div className="flex items-center gap-2.5">
        <Controller
          control={form.control}
          name="signOutOthers"
          render={({ field }) => (
            <Checkbox id="signOutOthers" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
          )}
        />
        <Label htmlFor="signOutOthers" className="font-normal">
          Sign out of all other devices
        </Label>
      </div>
      <Button type="submit" className="justify-self-start" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Change password
      </Button>
    </form>
  );
}

export function SetPasswordForm() {
  const router = useRouter();
  const form = useForm<z.infer<typeof setPasswordSchema>>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { newPassword: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    const r = await setPasswordAction(v);
    if (!r.ok) return toast.error(r.message);
    form.reset();
    toast.success("Password added. You can now sign in with email too.");
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-5">
      <p className="text-sm text-muted-foreground">
        You sign in with Google. Add a password to also sign in with your email, and to turn on two-factor
        authentication.
      </p>
      {(["newPassword", "confirm"] as const).map((name) => (
        <Field
          key={name}
          id={name}
          label={name === "newPassword" ? "New password" : "Confirm password"}
          error={errors[name]?.message}
        >
          <Controller
            control={form.control}
            name={name}
            render={({ field }) => (
              <PasswordInput
                id={name}
                autoComplete="new-password"
                showStrength={name === "newPassword"}
                aria-invalid={!!errors[name]}
                {...field}
              />
            )}
          />
        </Field>
      ))}
      <Button type="submit" className="justify-self-start" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Add password
      </Button>
    </form>
  );
}
