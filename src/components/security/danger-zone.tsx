"use client";

import { Download, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { deleteAccountAction } from "@/server/modules/account/actions";

export function DangerZone({
  email,
  hasPassword,
  hasChannel,
}: {
  email: string;
  hasPassword: boolean;
  hasChannel: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const ready = confirmEmail.trim().toLowerCase() === email.toLowerCase() && (!hasPassword || password.length > 0);

  async function onDelete(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const r = await deleteAccountAction({ confirmEmail, password: hasPassword ? password : undefined });
    if (!r.ok) {
      setBusy(false);
      setPassword("");
      setFieldErrors(r.fieldErrors ?? {});
      if (!r.fieldErrors) setError(r.message);
      return;
    }
    // Session cookies are cleared server-side; a full reload resets all client state.
    window.location.assign(new URL("/login?deleted=1", window.location.origin).toString());
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">Download your data</p>
          <p className="text-sm text-muted-foreground">
            A JSON file with your profile, preferences, activity and notifications.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href="/api/account/export" download>
            <Download /> Download
          </a>
        </Button>
      </div>
      <div className="h-px bg-border" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-destructive">Delete account</p>
          <p className="text-sm text-muted-foreground">
            Permanently remove your account{hasChannel ? ", your channel and its deals" : ""}. This can&apos;t be
            undone.
          </p>
        </div>
        <AlertDialog
          open={open}
          onOpenChange={(o) => (
            setOpen(o),
            !o && (setConfirmEmail(""), setPassword(""), setError(null), setFieldErrors({}))
          )}
        >
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm">
              <Trash2 /> Delete account
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <form onSubmit={onDelete} className="grid gap-4">
              <AlertDialogTitle>Delete your account?</AlertDialogTitle>
              <AlertDialogDescription>
                You&apos;ll be signed out everywhere. Your saves, follows and history are removed now and personal data
                is erased within 30 days.
                {hasChannel ? " Your channel will be taken offline." : ""}
              </AlertDialogDescription>
              {error && <Callout tone="error">{error}</Callout>}
              <Field id="confirmEmail" label={`Type ${email} to confirm`} error={fieldErrors.confirmEmail?.[0]}>
                <Input
                  id="confirmEmail"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                />
              </Field>
              {hasPassword && (
                <Field id="deletePassword" label="Password" error={fieldErrors.password?.[0]}>
                  <PasswordInput
                    id="deletePassword"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Keep my account</AlertDialogCancel>
                <Button type="submit" variant="destructive" disabled={!ready || busy}>
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  Delete forever
                </Button>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
