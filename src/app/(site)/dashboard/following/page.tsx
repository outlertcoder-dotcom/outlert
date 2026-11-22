import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ChannelCard, ChannelCardSkeleton } from "@/components/channels/channel-card";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { requireUserPage } from "@/server/auth/page-guards";
import { followingPage } from "@/server/modules/channels/public";

export const metadata: Metadata = { title: "Following", robots: { index: false } };

export default function FollowingPage({ searchParams }: PageProps<"/dashboard/following">) {
  return (
    <>
      <PageHeader title="Following" description="Channels you follow. You'll get a notification when they post a new deal." />
      <Suspense
        fallback={
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <ChannelCardSkeleton key={i} />
            ))}
          </div>
        }
      >
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/dashboard/following">["searchParams"] }) {
  await connection();
  const { actor } = await requireUserPage("/dashboard/following");
  const page = Math.max(1, Math.min(200, Number((await searchParams).page) || 1));
  const result = await followingPage(actor.id, page);
  if (result.total === 0) {
    return (
      <EmptyState
        icon={Users}
        title="You're not following anyone yet"
        description="Follow shops and sellers to see their new deals first."
        action={
          <Button asChild>
            <Link href="/channels">Find channels</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {result.items.map((c) => (
          <li key={c.id}>
            <ChannelCard channel={c} />
          </li>
        ))}
      </ul>
      <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => (p === 1 ? "/dashboard/following" : `/dashboard/following?page=${p}`)} />
    </div>
  );
}
