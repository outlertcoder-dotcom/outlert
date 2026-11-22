import { BadgeCheck, Clock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { VerificationForm } from "@/components/business/verification-form";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { verificationState } from "@/server/modules/trust/verification";

export const metadata: Metadata = { title: "Verification", robots: { index: false } };

export default function VerificationPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Get verified" description="A verified badge tells buyers your business is real. It appears on your channel and every deal." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const { channel } = await requireChannelOwnerPage("/business/verification");
  const s = await verificationState(channel.id);
  const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
  if (s.channel.verificationStatus === "VERIFIED") {
    return (
      <Section id="status" title="You're verified">
        <p className="flex items-start gap-3 text-sm">
          <BadgeCheck className="size-6 shrink-0 text-verified" aria-hidden />
          <span>Verified since {date(s.channel.verifiedAt)}. We may ask you to confirm your details once a year.</span>
        </p>
      </Section>
    );
  }
  if (s.channel.verificationStatus === "PENDING") {
    return (
      <Section id="status" title="We're reviewing your request">
        <p className="flex items-start gap-3 text-sm">
          <Clock className="size-6 shrink-0 text-primary" aria-hidden />
          <span>Sent {date(s.last?.submittedAt ?? null)} for {s.last?.legalName}. We usually reply within 2 business days and will notify you.</span>
        </p>
      </Section>
    );
  }
  if (s.channel.kind !== "BUSINESS") {
    return (
      <Section id="status" title="Verification is for businesses">
        <p className="text-sm text-muted-foreground">
          Your channel is set up as an individual seller. If you run a registered business, switch the channel type in{" "}
          <Link href="/business/channel-settings" className="font-medium text-primary hover:underline">channel settings</Link> first.
        </p>
      </Section>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Section id="request" title="Send a request" description={s.last?.status === "REJECTED" ? `Your last request wasn't approved: ${s.last.reviewerNote ?? ""}` : undefined}>
        <VerificationForm />
      </Section>
      <Section id="how" title="How it works">
        <ol className="flex flex-col gap-3 text-sm">
          <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-primary" aria-hidden /> We check the documents match your channel&apos;s name, address and contact details.</li>
          <li className="flex gap-3"><Clock className="size-5 shrink-0 text-primary" aria-hidden /> A person reviews every request, usually within 2 business days.</li>
          <li className="flex gap-3"><BadgeCheck className="size-5 shrink-0 text-verified" aria-hidden /> Once approved, the badge appears everywhere your channel does. Verification is free.</li>
        </ol>
      </Section>
    </div>
  );
}
