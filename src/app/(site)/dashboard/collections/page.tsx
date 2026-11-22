import { FolderHeart } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CollectionTiles } from "@/components/collections/collection-tiles";
import { NewCollectionButton } from "@/components/collections/collection-manager";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { listCollections } from "@/server/modules/collections/service";

export const metadata: Metadata = { title: "Collections", robots: { index: false } };

export default function CollectionsPage() {
  return (
    <>
      <PageHeader title="Collections" description="Group deals into lists, like gift ideas or a home refresh. Share a list with a link when you want to." actions={<NewCollectionButton />} />
      <Suspense fallback={<Skeleton className="h-72 rounded-xl" />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const { actor } = await requireUserPage("/dashboard/collections");
  const items = await listCollections(actor.id);
  if (!items.length) return <EmptyState icon={FolderHeart} title="No collections yet" description="Open any deal and choose “Add to collection”, or create one here." />;
  return <CollectionTiles items={items} />;
}
