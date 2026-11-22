import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthErrorPanel } from "@/components/auth/auth-error-panel";

export const metadata: Metadata = { title: "Sign-in problem", robots: { index: false } };

export default function AuthErrorPage() {
  return (
    <Suspense>
      <AuthErrorPanel />
    </Suspense>
  );
}
