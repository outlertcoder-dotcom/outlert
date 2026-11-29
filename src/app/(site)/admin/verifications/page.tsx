import { BadgeCheck, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RevealRegistration, VerificationDecision } from "@/components/admin/verification-decision";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { verificationQueue } from "@/server/modules/trust/verification";
import { formatPlace } from "@/lib/geo";

export const metadata: Metadata = { title: "Verifications", robots: { index: false, follow: false } };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default function VerificationsPage({ searchParams }: PageProps<"/admin/verifications">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Business verification" description="Check the documents match the channel's name, address and contact details. Opening a document or registration number is logged." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Queue({ searchParams }: { searchParams: PageProps<"/admin/verifications">["searchParams"] }) {
  await connection();
  const { actor } = await requirePermissionPage("VERIFICATIONS_DECIDE", "/admin/verifications");
  const s = one((await searchParams).status);
  const status = s === "VERIFIED" || s === "REJECTED" ? s : "PENDING";
  const items = await verificationQueue(status);
  const tab = (k: typeof status, label: string) => (
    <Link href={k === "PENDING" ? "/admin/verifications" : `/admin/verifications?status=${k}`} aria-current={status === k ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", status === k ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-accent")}>
      {label}
    </Link>
  );
  return (
    <>
      <nav aria-label="Request status" className="inline-flex w-fit gap-1 rounded-lg border bg-card p-0.5">
        {tab("PENDING", "Waiting")}
        {tab("VERIFIED", "Approved")}
        {tab("REJECTED", "Not approved")}
      </nav>
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-12 text-center">
          <BadgeCheck className="size-10 text-muted-foreground" aria-hidden />
          <p className="font-medium">{status === "PENDING" ? "No requests waiting" : "Nothing here yet"}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((r) => (
            <li key={r.id} className="grid gap-5 rounded-xl border bg-card p-5 shadow-xs lg:grid-cols-2">
              <div className="flex flex-col gap-3">
                <div>
                  <h2 className="font-semibold">{r.legalName}</h2>
                  <p className="text-sm text-muted-foreground">
                    for <Link href={`/admin/channels/${r.channel.id}`} className="font-medium text-foreground hover:underline">{r.channel.name} (@{r.channel.handle})</Link> · sent {date(r.submittedAt)}
                  </p>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">Registration no.</dt>
                  <dd>{r.registrationNumber ? <RevealRegistration requestId={r.id} masked={r.registrationNumber} /> : "Not given"}</dd>
                  <dt className="text-muted-foreground">Channel address</dt>
                  <dd>{r.channel.address ? [r.channel.address.line1, formatPlace(r.channel.address), r.channel.address.postalCode].filter(Boolean).join(", ") : "Online only"}</dd>
                  <dt className="text-muted-foreground">Website</dt>
                  <dd className="truncate">{r.channel.websiteUrl ?? "—"}</dd>
                  <dt className="text-muted-foreground">Contact</dt>
                  <dd>{[r.channel.publicEmail, r.channel.phoneE164].filter(Boolean).join(" · ") || "—"}</dd>
                  <dt className="text-muted-foreground">Owner</dt>
                  <dd><Link href={`/admin/users/${r.channel.owner.id}`} className="hover:underline">{r.channel.owner.name}</Link> <span className="text-muted-foreground">({r.channel.owner.email})</span></dd>
                  <dt className="text-muted-foreground">On Outlert since</dt>
                  <dd>{date(r.channel.createdAt)} · {r.channel.followerCount} followers</dd>
                </dl>
              </div>
              <div className="flex flex-col gap-3 lg:border-l lg:pl-5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">Documents</span>
                  {r.documents.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {r.documents.map((d) => (
                        <li key={d.index}>
                          <a href={`/admin/verifications/${r.id}/doc/${d.index}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted">
                            <FileText className="size-4" aria-hidden /> Document {d.index + 1} <span className="text-xs text-muted-foreground">{d.type}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Deleted after the retention period.</p>
                  )}
                </div>
                {status === "PENDING" ? (
                  <VerificationDecision requestId={r.id} ownChannel={r.channel.owner.id === actor.id} />
                ) : (
                  <p className="text-sm">
                    <Badge variant={status === "VERIFIED" ? "success" : "muted"}>{status === "VERIFIED" ? "Approved" : "Not approved"}</Badge>{" "}
                    <span className="text-muted-foreground">by {r.reviewer?.name ?? "—"}, {date(r.decidedAt)}</span>
                    {r.reviewerNote ? <span className="mt-1 block text-muted-foreground">{r.reviewerNote}</span> : null}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
