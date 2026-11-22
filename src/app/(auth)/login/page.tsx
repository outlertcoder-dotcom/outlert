import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeader } from "@/components/auth/auth-header";
import { LoginForm } from "@/components/auth/login-form";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { Skeleton } from "@/components/ui/skeleton";
import { integrations } from "@/server/env";

export const metadata: Metadata = { title: "Sign in", robots: { index: false }, alternates: { canonical: "/login" } };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  const { google } = integrations();
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
      <AuthHeader title="Welcome back" description="Sign in to see deals from the channels you follow." />
      <Suspense fallback={<FormSkeleton />}>
        <LoginForm googleEnabled={google} />
      </Suspense>
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-label="Loading">
      <Skeleton className="h-11" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-11" />
    </div>
  );
}
