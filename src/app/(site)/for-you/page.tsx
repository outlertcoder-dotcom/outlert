import { SlidersHorizontal, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DealGrid, DealGridSkeleton } from "@/components/deals/deal-grid";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { areaFor, getDiscoveryContext } from "@/server/modules/deals/context";
import { markSaved } from "@/server/modules/deals/queries";
import { forYou, hasSignals } from "@/server/modules/discovery/recommend";

export const metadata: Metadata = { title: "For you", robots: { index: false } };

export default function ForYouPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Sparkles className="size-6 text-primary" aria-hidden /> For you
          </h1>
          <p className="mt-1 text-muted-foreground">Deals picked from channels you follow, categories you like and what&apos;s close to you. Each card says why.</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/settings#interests">
            <SlidersHorizontal aria-hidden /> Tune your interests
          </Link>
        </Button>
      </header>
      <Suspense fallback={<DealGridSkeleton count={12} />}>
        <Feed />
      </Suspense>
    </div>
  );
}

async function Feed() {
  const ctx = await getDiscoveryContext();
  if (!ctx.viewerId) redirect("/login?next=/for-you");
  if (!(await hasSignals(ctx.viewerId))) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Tell us what you like"
        description="Pick a few categories or follow some channels, and we'll start picking deals for you."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/dashboard/settings#interests">Choose interests</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/channels">Find channels</Link>
            </Button>
          </div>
        }
      />
    );
  }
  const items = await forYou(ctx.viewerId, areaFor(ctx), { limit: 36 });
  await markSaved(items, ctx.viewerId);
  if (!items.length) return <EmptyState icon={Sparkles} title="Nothing new right now" description="You've seen everything that matches. Check back soon." />;
  return <DealGrid deals={items} now={ctx.now} unit={ctx.unit} surface="for_you" />;
}
