"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { safeInternalPath } from "@/lib/url";

/** Landing page for the email verification link (success or invalid/expired token). */
export function VerifiedPanel() {
  const params = useSearchParams();
  const error = params.get("error");
  const next = safeInternalPath(params.get("next"), "/dashboard?welcome=1");

  if (error) {
    return (
      <div className="flex flex-col items-center text-center">
        <span className="mb-5 flex size-16 items-center justify-center rounded-full bg-destructive/10">
          <XCircle className="size-8 text-destructive" aria-hidden />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">This link didn&apos;t work</h1>
        <p className="mt-2 text-muted-foreground">
          It may have expired or already been used. Sign in and we&apos;ll send you a fresh one.
        </p>
        <Button className="mt-6 w-full" asChild>
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center text-center">
      <span className="mb-5 flex size-16 items-center justify-center rounded-full bg-success/12">
        <CheckCircle2 className="size-8 text-success" aria-hidden />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">Email confirmed</h1>
      <p className="mt-2 text-muted-foreground">Your account is ready. Let&apos;s find you some deals.</p>
      <Button className="mt-6 w-full" size="lg" asChild>
        <Link href={next}>Continue</Link>
      </Button>
    </div>
  );
}
