import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { AppealForm } from "@/components/trust/appeal-form";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { standingFor } from "@/server/modules/trust/appeals";

export const metadata: Metadata = { title: "Account standing", robots: { index: false } };

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default function StandingPage() {
  return (
    <>
      <PageHeader title="Account standing" description="Decisions our team made about your account, channel or deals, and how to appeal them." />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Standing />
      </Suspense>
    </>
  );
}

async function Standing() {
  const { actor } = await requireUserPage("/dashboard/standing");
  const s = await standingFor(actor.id);
  const good = s.strikes === 0 && !s.channel;
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="summary-h" className={`flex items-start gap-4 rounded-xl border p-5 ${good ? "bg-card" : "border-warning/40 bg-warning/5"}`}>
        {good ? <CheckCircle2 className="mt-0.5 size-7 shrink-0 text-success" aria-hidden /> : <ShieldAlert className="mt-0.5 size-7 shrink-0 text-warning" aria-hidden />}
        <div className="flex flex-col gap-1">
          <h2 id="summary-h" className="font-semibold">
            {good ? "Your account is in good standing" : s.channel?.status === "SUSPENDED" ? `@${s.channel.handle} is suspended` : s.channel?.trustLevel === "RESTRICTED" ? `New deals from @${s.channel.handle} are reviewed first` : `${s.strikes} ${s.strikes === 1 ? "decision" : "decisions"} in the last 12 months`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {good
              ? "Thanks for following the rules. Nothing here needs your attention."
              : "Repeated problems can lead to your channel being restricted or suspended. Decisions that are overturned on appeal don't count."}{" "}
            <Link href="/terms" className="font-medium text-primary hover:underline">
              Read the rules
            </Link>
          </p>
        </div>
      </section>

      <Section id="history" title="Decisions" description={`You can appeal most decisions within ${s.windowDays} days. Someone who wasn't involved will review your appeal.`}>
        {s.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No decisions yet.</p>
        ) : (
          <ol className="-my-2 divide-y">
            {s.items.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{i.label}</span>
                  {i.appeal ? <Badge variant={i.appeal.status === "OVERTURNED" ? "success" : i.appeal.status === "UPHELD" ? "muted" : "warning"}>{i.appeal.status === "OPEN" ? "Appeal in review" : i.appeal.status === "OVERTURNED" ? "Overturned on appeal" : "Upheld on appeal"}</Badge> : null}
                  <span className="text-xs text-muted-foreground">{fmt(i.at)}</span>
                </div>
                {i.deal ? (
                  <p className="text-sm">
                    Deal:{" "}
                    <Link href={i.deal.href} className="font-medium hover:underline">
                      {i.deal.title}
                    </Link>
                  </p>
                ) : i.channel ? (
                  <p className="text-sm">Channel: @{i.channel.handle}</p>
                ) : null}
                {i.message ? <p className="text-sm text-muted-foreground">{i.message}</p> : null}
                {i.appeal?.decisionNote ? (
                  <p className="rounded-md bg-muted/60 p-3 text-sm">
                    <span className="font-medium">Our reply: </span>
                    {i.appeal.decisionNote}
                  </p>
                ) : null}
                {i.canAppeal && i.appealBy ? <AppealForm actionId={i.id} by={fmt(i.appealBy)} /> : null}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
