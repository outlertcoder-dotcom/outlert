import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { PageHeader } from "@/components/dashboard/page-header";
import { Pagination } from "@/components/deals/pagination";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/time";
import { requireChannelOwnerPage } from "@/server/auth/page-guards";
import { followersPage } from "@/server/modules/channels/manage";

export const metadata: Metadata = { title: "Followers", robots: { index: false } };

export default function FollowersPage({ searchParams }: PageProps<"/business/followers">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <List searchParams={searchParams} />
    </Suspense>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/business/followers">["searchParams"] }) {
  await connection();
  const { channel } = await requireChannelOwnerPage("/business/followers");
  const page = Math.max(1, Math.min(500, Number((await searchParams).page) || 1));
  const result = await followersPage(channel.id, page);
  return (
    <>
      <PageHeader title="Followers" description={`${result.total.toLocaleString("en-US")} ${result.total === 1 ? "person follows" : "people follow"} @${channel.handle}. They're notified when you publish a deal.`} />
      {result.total === 0 ? (
        <EmptyState
          icon={Users}
          title="No followers yet"
          description="Share your channel link and post deals regularly. Followers hear about every new deal."
          action={
            <Button asChild variant="outline">
              <Link href={`/channels/${channel.handle}`}>View your channel</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="divide-y rounded-xl border bg-card">
            {result.items.map((f, i) => (
              <li key={`${f.followedAt}-${i}`} className="flex items-center gap-3 px-4 py-3">
                <ChannelAvatar name={f.name || "?"} url={null} size="sm" />
                <span className="flex-1 truncate text-sm font-medium">{f.name || "Outlert member"}</span>
                <span className="text-xs text-muted-foreground">Followed {formatDateTime(f.followedAt, { style: "date" })}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">For their privacy, followers&apos; emails and locations aren&apos;t shared with channels.</p>
          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => (p === 1 ? "/business/followers" : `/business/followers?page=${p}`)} />
        </div>
      )}
    </>
  );
}
