import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { ConnectedAccounts } from "@/components/security/connected-accounts";
import { DangerZone } from "@/components/security/danger-zone";
import { ChangePasswordForm, SetPasswordForm } from "@/components/security/password-section";
import { SessionsSection } from "@/components/security/sessions-section";
import { TwoFactorSection } from "@/components/security/two-factor-section";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { integrations } from "@/server/env";
import { getAccountOverview, listSessions } from "@/server/modules/account/service";

export const metadata: Metadata = { title: "Security", robots: { index: false } };

export default function SecurityPage() {
  return (
    <>
      <PageHeader title="Security" description="Protect your account and see where you're signed in." />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-xl" />}>
        <SecurityContent />
      </Suspense>
    </>
  );
}

async function SecurityContent() {
  const { actor, session } = await requireUserPage("/dashboard/security");
  const [o, sessions] = await Promise.all([getAccountOverview(actor.id), listSessions(actor.id, session.id)]);
  const { google } = integrations();
  const timeZone = o.user.timeZone ?? undefined;

  return (
    <div className="flex flex-col gap-6">
      <Section
        id="password"
        title="Password"
        description={o.hasPassword ? "Use a long password you don't use anywhere else." : undefined}
      >
        {o.hasPassword ? <ChangePasswordForm /> : <SetPasswordForm />}
      </Section>
      <Section
        id="two-factor"
        title="Two-factor authentication"
        description="A second step when you sign in with your password."
      >
        <TwoFactorSection enabled={o.user.twoFactorEnabled} hasPassword={o.hasPassword} />
      </Section>
      <Section id="sessions" title="Where you're signed in" description="Sign out of any device you don't recognize.">
        <SessionsSection sessions={sessions} timeZone={timeZone} />
      </Section>
      <Section id="connected" title="Connected accounts">
        <ConnectedAccounts
          googleAccountId={o.linkedAccounts.find((a) => a.providerId === "google")?.id ?? null}
          hasPassword={o.hasPassword}
          googleEnabled={google}
        />
      </Section>
      <Section id="data" title="Your data">
        <DangerZone email={o.user.email} hasPassword={o.hasPassword} hasChannel={Boolean(o.channel)} />
      </Section>
    </div>
  );
}
