import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { DealEditor } from "@/components/business/deals/deal-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { emptyDealForm } from "@/lib/validation/deal";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { getCategoryTree } from "@/server/modules/categories/queries";
import { editorContext, toEditorCategories } from "@/server/modules/deals/manage";

export const metadata: Metadata = { title: "New deal", robots: { index: false } };

export default function NewDealPage() {
  return (
    <>
      <PageHeader title="New deal" description="Fill in what buyers need to know. You can save a draft at any point." />
      <Suspense fallback={<Skeleton className="h-[60vh] rounded-xl" />}>
        <Editor />
      </Suspense>
    </>
  );
}

async function Editor() {
  await connection();
  const { actor, channel } = await requireChannelOwnerPage("/business/deals/new");
  const [ctx, tree] = await Promise.all([editorContext(actor.id), getCategoryTree()]);
  if (!ctx) return null;
  const defaults = { ...emptyDealForm({ hasChannelAddress: Boolean(ctx.addressLabel), countryCode: ctx.countryCode, currency: ctx.currency }), categoryId: channel.categoryId ?? "" };
  return <DealEditor status={null} defaults={defaults} previews={{}} categories={toEditorCategories(tree)} channel={ctx} />;
}
