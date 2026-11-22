import { ArrowRight, Bell, MapPin, ShieldAlert, ShieldCheck, Sparkles, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatRelative } from "@/lib/time";
import { requireUserPage } from "@/server/auth/page-guards";
import { getAccountOverview } from "@/server/modules/account/service";
import { listForUser } from "@/server/modules/notifications/service";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const { actor } = await requireUserPage("/dashboard");
  const [o, recent, params] = await Promise.all([
    getAccountOverview(actor.id),
    listForUser(actor.id, { limit: 5 }),
    searchParams,
  ]);
  const firstName = o.user.name.split(" ")[0];
  const profileComplete = Boolean(o.user.postalCode) && o.interestCount > 0;

  return (
    <>
      <PageHeader
        title={`Hi, ${firstName}`}
        description={`Member since ${formatDateTime(o.user.createdAt, { style: "date", timeZone: o.user.timeZone ?? undefined })}`}
        actions={
          o.user.platformRole !== "USER" ? (
            <Badge variant="verified" className="self-start text-sm sm:self-auto">
              <ShieldCheck /> {o.user.platformRole === "OWNER" ? "Platform owner" : "Admin"}
            </Badge>
          ) : null
        }
      />

      {params.welcome === "1" && (
        <Callout tone="success" title="You're all set" className="mb-6">
          Add your location and a few interests so we can show you deals nearby and in categories you like.
        </Callout>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          href="/dashboard/notifications"
          icon={Bell}
          label="Unread notifications"
          value={String(o.unreadNotifications)}
          cta="Open inbox"
        />
        <StatCard
          href="/dashboard/settings"
          icon={MapPin}
          label="Profile"
          value={profileComplete ? "Complete" : "Needs details"}
          tone={profileComplete ? "good" : "warn"}
          cta={profileComplete ? "Edit profile" : "Add details"}
        />
        <StatCard
          href="/dashboard/security"
          icon={o.user.twoFactorEnabled ? ShieldCheck : ShieldAlert}
          label="Two-factor authentication"
          value={o.user.twoFactorEnabled ? "On" : "Off"}
          tone={o.user.twoFactorEnabled ? "good" : "warn"}
          cta={o.user.twoFactorEnabled ? "Manage security" : "Turn it on"}
        />
        <StatCard
          href="/business/upgrade"
          icon={Store}
          label="Your channel"
          value={o.channel ? `@${o.channel.handle}` : "Not created"}
          cta={o.channel ? "View channel details" : "Start selling for free"}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="recent-heading" className="rounded-xl border bg-card shadow-xs">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 id="recent-heading" className="font-semibold">
              Recent notifications
            </h2>
            <Link href="/dashboard/notifications" className="text-sm font-medium text-primary hover:underline">
              View all
            </Link>
          </div>
          {recent.items.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">No notifications yet.</p>
          ) : (
            <ul className="divide-y">
              {recent.items.map((n) => (
                <li key={n.id} className="flex gap-3 px-5 py-3.5">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-primary"}`}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${n.readAt ? "" : "font-semibold"}`}>{n.title}</p>
                    {n.body && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{n.body}</p>}
                  </div>
                  <time dateTime={n.createdAt} className="shrink-0 text-xs text-muted-foreground">
                    {formatRelative(n.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!o.channel && (
          <aside className="flex flex-col rounded-xl border bg-gradient-to-br from-[var(--gradient-from)] to-[var(--gradient-to)] p-6">
            <Sparkles className="size-6 text-primary" aria-hidden />
            <h2 className="mt-3 text-lg font-semibold">Got deals to share?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Turn your account into a free channel. Post deals, build followers and see how people find you. No
              paperwork needed.
            </p>
            <Button className="mt-5 self-start" asChild>
              <Link href="/business/upgrade">
                Create a channel <ArrowRight />
              </Link>
            </Button>
          </aside>
        )}
      </div>
    </>
  );
}

function StatCard({
  href,
  icon: Icon,
  label,
  value,
  cta,
  tone,
}: {
  href: string;
  icon: typeof Bell;
  label: string;
  value: string;
  cta: string;
  tone?: "good" | "warn";
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-xl border bg-card p-5 shadow-xs transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon
          className={`size-4.5 ${tone === "warn" ? "text-warning" : tone === "good" ? "text-success" : "text-primary"}`}
          aria-hidden
        />
        {label}
      </span>
      <span className="tabular mt-2 truncate text-2xl font-bold tracking-tight">{value}</span>
      <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">
        {cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}

function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="mt-2 h-5 w-64" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-8 h-72 rounded-xl" />
    </div>
  );
}
