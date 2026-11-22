import { FolderHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditCollection, RemoveFromCollection, VisibilityNote } from "@/components/collections/collection-manager";
import { DealCard } from "@/components/deals/deal-card";
import { ShareButton } from "@/components/deals/deal-actions";
import { DealGridSkeleton } from "@/components/deals/deal-grid";
import { EmptyState } from "@/components/states/empty-state";
import { getViewer } from "@/server/auth/guards";
import { getCollection } from "@/server/modules/collections/service";
import { markSaved } from "@/server/modules/deals/queries";

// Shared collections are reachable by link but kept out of search engines.
export const metadata: Metadata = { title: "Collection", robots: { index: false, follow: true } };
export function generateStaticParams() {
  return [{ collectionId: "__none__" }];
}

export default function CollectionPage({ params }: PageProps<"/collections/[collectionId]">) {
  return (
    <Suspense fallback={<DealGridSkeleton count={8} />}>
      <View params={params} />
    </Suspense>
  );
}

async function View({ params }: { params: PageProps<"/collections/[collectionId]">["params"] }) {
  const { collectionId } = await params;
  const viewer = await getViewer();
  const c = await getCollection(collectionId, viewer?.id ?? null);
  if (!c) notFound();
  const now = c.now;
  if (viewer) await markSaved([...c.live, ...c.ended], viewer.id);
  return (
    <div className="flex flex-col gap-6">
      {c.isOwner ? (
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <Link href="/dashboard/collections" className="hover:underline">Collections</Link> / <span className="text-foreground">{c.name}</span>
        </nav>
      ) : null}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">{c.name}</h1>
          {c.description ? <p className="text-muted-foreground">{c.description}</p> : null}
          <p className="text-sm text-muted-foreground">
            {c.isOwner ? <VisibilityNote isPublic={c.isPublic} /> : <>A collection by {c.ownerName}</>} · {c.live.length} live {c.live.length === 1 ? "deal" : "deals"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.isPublic ? <ShareButton title={c.name} url={`/collections/${c.id}`} /> : null}
          {c.isOwner ? <EditCollection id={c.id} name={c.name} description={c.description} isPublic={c.isPublic} /> : null}
        </div>
      </header>
      {c.live.length + c.ended.length === 0 ? (
        <EmptyState icon={FolderHeart} title="This collection is empty" description={c.isOwner ? "Open any deal and choose “Add to collection”." : "Nothing here yet."} />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {c.live.map((d, i) => (
              <li key={d.id} className="relative">
                <DealCard deal={d} now={now} position={i} surface="collection" />
                {c.isOwner ? <RemoveFromCollection id={c.id} dealId={d.id} title={d.title} /> : null}
              </li>
            ))}
          </ul>
          {c.ended.length ? (
            <section aria-labelledby="ended-h" className="flex flex-col gap-3">
              <h2 id="ended-h" className="font-semibold text-muted-foreground">Ended</h2>
              <ul className="grid grid-cols-2 gap-3 opacity-75 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {c.ended.map((d, i) => (
                  <li key={d.id} className="relative">
                    <DealCard deal={d} now={now} position={i} surface="collection.ended" />
                    {c.isOwner ? <RemoveFromCollection id={c.id} dealId={d.id} title={d.title} /> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
