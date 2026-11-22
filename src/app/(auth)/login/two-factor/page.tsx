import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeader } from "@/components/auth/auth-header";
import { TwoFactorForm } from "@/components/auth/two-factor-form";

export const metadata: Metadata = { title: "Two-step verification", robots: { index: false } };

export default function TwoFactorPage() {
  return (
    <>
      <AuthHeader title="Two-step verification" description="One more step to keep your account safe." />
      <Suspense>
        <TwoFactorForm />
      </Suspense>
    </>
  );
}
