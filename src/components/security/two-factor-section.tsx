"use client";

import { Copy, Download, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useState } from "react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/password-input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

type Step =
  | { kind: "idle" }
  | { kind: "password"; purpose: "enable" | "disable" | "codes" }
  | { kind: "scan"; qr: string; secret: string; backupCodes: string[] }
  | { kind: "codes"; backupCodes: string[] };

function secretFromUri(uri: string): string {
  return new URL(uri).searchParams.get("secret") ?? "";
}

export function TwoFactorSection({ enabled, hasPassword }: { enabled: boolean; hasPassword: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setStep({ kind: "idle" });
    setPassword("");
    setCode("");
    setError(null);
  };

  async function submitPassword(purpose: "enable" | "disable" | "codes") {
    setBusy(true);
    setError(null);
    try {
      if (purpose === "enable") {
        const { data, error } = await authClient.twoFactor.enable({ password });
        if (error || !data) return setError(authErrorMessage(error));
        if (data.method !== "totp") return setError("Authenticator setup isn't available right now.");
        const qr = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 220, errorCorrectionLevel: "M" });
        setStep({ kind: "scan", qr, secret: secretFromUri(data.totpURI), backupCodes: data.backupCodes });
      } else if (purpose === "disable") {
        const { error } = await authClient.twoFactor.disable({ password });
        if (error) return setError(authErrorMessage(error));
        toast.success("Two-factor authentication is off");
        close();
        router.refresh();
      } else {
        const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
        if (error || !data) return setError(authErrorMessage(error));
        setStep({ kind: "codes", backupCodes: data.backupCodes });
      }
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function verify(backupCodes: string[]) {
    setBusy(true);
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.trim() });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    toast.success("Two-factor authentication is on");
    setCode("");
    setStep({ kind: "codes", backupCodes });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {enabled ? (
            <ShieldCheck className="size-6 text-success" aria-hidden />
          ) : (
            <ShieldOff className="size-6 text-muted-foreground" aria-hidden />
          )}
          <div>
            <p className="font-medium">
              Authenticator app{" "}
              <Badge variant={enabled ? "success" : "muted"} className="ml-1 align-middle">
                {enabled ? "On" : "Off"}
              </Badge>
            </p>
            <p className="text-sm text-muted-foreground">
              Use Google Authenticator, 1Password, Authy or similar to get sign-in codes.
            </p>
          </div>
        </div>
        {hasPassword && (
          <div className="flex flex-wrap gap-2">
            {enabled ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setStep({ kind: "password", purpose: "codes" })}>
                  New backup codes
                </Button>
                <Button variant="outline" size="sm" onClick={() => setStep({ kind: "password", purpose: "disable" })}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setStep({ kind: "password", purpose: "enable" })}>
                Turn on
              </Button>
            )}
          </div>
        )}
      </div>
      {!hasPassword && (
        <Callout tone="info">
          Add a password above to turn on two-factor authentication. It protects email sign-in; Google sign-in is
          protected by your Google account&apos;s own 2-Step Verification.
        </Callout>
      )}

      <AlertDialog open={step.kind !== "idle"} onOpenChange={(o) => !o && close()}>
        <AlertDialogContent>
          {step.kind === "password" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitPassword(step.purpose);
              }}
              className="grid gap-4"
            >
              <AlertDialogTitle>
                {step.purpose === "enable"
                  ? "Turn on two-factor authentication"
                  : step.purpose === "disable"
                    ? "Turn off two-factor authentication"
                    : "Generate new backup codes"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {step.purpose === "codes"
                  ? "Your old backup codes will stop working."
                  : "Confirm it's you by entering your password."}
              </AlertDialogDescription>
              {error && <Callout tone="error">{error}</Callout>}
              <Field id="tfa-password" label="Password">
                <PasswordInput
                  id="tfa-password"
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
                <Button
                  type="submit"
                  variant={step.purpose === "disable" ? "destructive" : "default"}
                  disabled={!password || busy}
                >
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  Continue
                </Button>
              </AlertDialogFooter>
            </form>
          )}

          {step.kind === "scan" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verify(step.backupCodes);
              }}
              className="grid gap-4"
            >
              <AlertDialogTitle>Scan this QR code</AlertDialogTitle>
              <AlertDialogDescription>
                Open your authenticator app, add an account, and scan the code. Then enter the 6-digit code it shows.
              </AlertDialogDescription>
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL generated in the browser */}
              <img
                src={step.qr}
                alt="QR code for your authenticator app"
                width={220}
                height={220}
                className="mx-auto rounded-lg border bg-white p-2"
              />
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-primary">
                  Can&apos;t scan? Enter the key manually
                </summary>
                <code className="mt-2 block rounded-md bg-muted p-2 font-mono text-xs break-all select-all">
                  {step.secret}
                </code>
              </details>
              {error && <Callout tone="error">{error}</Callout>}
              <Field id="tfa-code" label="6-digit code">
                <Input
                  id="tfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  className="tabular text-center text-xl tracking-[0.4em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </Field>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
                <Button type="submit" disabled={code.length !== 6 || busy}>
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  Verify and turn on
                </Button>
              </AlertDialogFooter>
            </form>
          )}

          {step.kind === "codes" && <BackupCodes codes={step.backupCodes} onDone={close} />}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join("\n");
  return (
    <div className="grid gap-4">
      <AlertDialogTitle>Save your backup codes</AlertDialogTitle>
      <AlertDialogDescription>
        If you lose your phone, each code lets you sign in once. Store them somewhere safe, like a password manager. You
        won&apos;t see them again.
      </AlertDialogDescription>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-4 font-mono text-sm" aria-label="Backup codes">
        {codes.map((c) => (
          <li key={c} className="select-all">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => toast.success("Copied"),
              () => toast.error("Couldn't copy"),
            )
          }
        >
          <Copy /> Copy
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([`Outlert backup codes\n\n${text}\n`], { type: "text/plain" }));
            const a = Object.assign(document.createElement("a"), { href: url, download: "outlert-backup-codes.txt" });
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download /> Download
        </Button>
      </div>
      <AlertDialogFooter>
        <Button type="button" onClick={onDone}>
          I&apos;ve saved them
        </Button>
      </AlertDialogFooter>
    </div>
  );
}
