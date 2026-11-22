import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeader } from "@/components/auth/auth-header";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignupForm } from "@/components/auth/signup-form";
import { integrations } from "@/server/env";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Join Outlert for free. Follow shops and sellers and get their best deals first.",
  alternates: { canonical: "/signup" },
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  const { google } = integrations();
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
      <AuthHeader title="Create your account" description="Free forever. Selling is free too." />
      <Suspense>
        <SignupForm googleEnabled={google} />
      </Suspense>
    </>
  );
}
