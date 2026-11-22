"use client";

import { Link2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

export function ConnectedAccounts({
  googleAccountId,
  hasPassword,
  googleEnabled,
}: {
  googleAccountId: string | null;
  hasPassword: boolean;
  googleEnabled: boolean;
}) {
  const googleLinked = Boolean(googleAccountId);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function link() {
    setBusy(true);
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/dashboard/security",
      errorCallbackURL: "/auth/error",
    });
    if (error) {
      setBusy(false);
      toast.error(authErrorMessage(error));
    }
  }

  async function unlink() {
    setBusy(true);
    const { error } = await authClient.unlinkAccount({ accountId: googleAccountId! });
    setBusy(false);
    if (error) return toast.error(authErrorMessage(error));
    toast.success("Google disconnected");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-muted" aria-hidden>
          <Link2 className="size-5 text-muted-foreground" />
        </span>
        <div>
          <p className="font-medium">
            Google{" "}
            <Badge variant={googleLinked ? "success" : "muted"} className="ml-1 align-middle">
              {googleLinked ? "Connected" : "Not connected"}
            </Badge>
          </p>
          <p className="text-sm text-muted-foreground">
            {googleLinked
              ? "You can sign in with Google."
              : "Connect to sign in with one tap. Only accounts with the same email can be connected."}
          </p>
        </div>
      </div>
      {googleLinked ? (
        hasPassword ? (
          <Button variant="outline" size="sm" onClick={unlink} disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Disconnect
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Add a password before disconnecting Google.</p>
        )
      ) : googleEnabled ? (
        <Button variant="outline" size="sm" onClick={link} disabled={busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Connect Google
        </Button>
      ) : null}
    </div>
  );
}
