import { Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Inbox } from "@/components/notifications/inbox";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUserPage } from "@/server/auth/page-guards";
import { getDisplayPrefs } from "@/server/modules/account/service";
import { listForUser, unreadCount } from "@/server/modules/notifications/service";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

export default function NotificationsPage() {
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates about your account, the channels you follow and your deals."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard/settings#notifications">
              <Settings /> Preferences
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <InboxLoader />
      </Suspense>
    </>
  );
}

async function InboxLoader() {
  const { actor } = await requireUserPage("/dashboard/notifications");
  const [page, unread, user] = await Promise.all([
    listForUser(actor.id, { limit: 20 }),
    unreadCount(actor.id),
    getDisplayPrefs(actor.id),
  ]);
  return <Inbox initial={page} initialUnread={unread} timeZone={user?.timeZone ?? undefined} />;
}
