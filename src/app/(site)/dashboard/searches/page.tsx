import { BellPlus } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/dashboard/page-header";
import { SavedSearchRow } from "@/components/search/saved-search-row";
import { EmptyState } from "@/components/states/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { listSavedSearches, MAX_SAVED } from "@/server/modules/discovery/saved-searches";

export const metadata: Metadata = { title: "Saved searches", robots: { index: false } };

export default function SavedSearchesPage() {
  return (
    <>
      <PageHeader title="Saved searches" description="We check for new matching deals every hour and send at most one alert per search a day." />
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const { actor } = await requireUserPage("/dashboard/searches");
  const items = await listSavedSearches(actor.id);
  if (!items.length) return <EmptyState icon={BellPlus} title="No saved searches" description="Search for something, then choose “Save search” to hear about new matches." />;
  return (
    <Section id="searches" title={`${items.length} of ${MAX_SAVED}`} description="Alerts appear in your notifications. Turn on email for “Deals matching your interests” in Settings.">
      <ul className="-my-4 divide-y">
        {items.map((s) => (
          <SavedSearchRow key={s.id} s={s} />
        ))}
      </ul>
    </Section>
  );
}
