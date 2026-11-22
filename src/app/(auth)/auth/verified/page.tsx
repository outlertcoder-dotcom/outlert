import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifiedPanel } from "@/components/auth/verified-panel";

export const metadata: Metadata = { title: "Email confirmed", robots: { index: false } };

export default function VerifiedPage() {
  return (
    <Suspense>
      <VerifiedPanel />
    </Suspense>
  );
}
