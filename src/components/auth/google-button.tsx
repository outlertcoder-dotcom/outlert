"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { safeInternalPath } from "@/lib/url";

/**
 * "Continue with Google".
 * Branding: Google's sign-in guidelines ask apps to use Google's official "G" mark.
 * Download it from https://developers.google.com/identity/branding-guidelines,
 * save it as public/brand/google-g.svg and set NEXT_PUBLIC_GOOGLE_MARK=1.
 * Until then the button is text-only (still compliant: no altered logo).
 */
const SHOW_MARK = process.env.NEXT_PUBLIC_GOOGLE_MARK === "1";
export function GoogleButton({ next, mode = "signin" }: { next?: string | null; mode?: "signin" | "signup" }) {
  const [pending, setPending] = useState(false);
  const lastUsed = typeof window !== "undefined" && authClient.getLastUsedLoginMethod() === "google";

  async function onClick() {
    setPending(true);
    const callbackURL = safeInternalPath(next, "/dashboard");
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL,
      newUserCallbackURL: "/dashboard?welcome=1",
      errorCallbackURL: "/auth/error",
    });
    if (error) {
      setPending(false);
      toast.error(error.message ?? "Google sign-in isn't available right now.");
    }
  }

  return (
    <Button type="button" variant="outline" size="lg" className="relative w-full" onClick={onClick} disabled={pending}>
      {pending ? (
        <Loader2 className="size-5 animate-spin" aria-hidden />
      ) : SHOW_MARK ? (
        // eslint-disable-next-line @next/next/no-img-element -- tiny static brand asset
        <img src="/brand/google-g.svg" alt="" width={20} height={20} className="size-5" />
      ) : null}
      {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
      {lastUsed && !pending && (
        <Badge variant="default" className="absolute -top-2.5 right-3 text-[10px]">
          Last used
        </Badge>
      )}
    </Button>
  );
}
