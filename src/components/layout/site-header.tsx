import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { AccountMenu } from "@/components/layout/account-menu";
import { getViewer, loadActor } from "@/server/auth/guards";
import { isStaff } from "@/server/auth/permissions";
import { getOwnChannelSummary } from "@/server/modules/channels/service";
import { MobileMenu } from "@/components/layout/mobile-menu";
import { AutoHideHeader } from "@/components/layout/auto-hide-header";
import { RailGate } from "@/components/layout/rail-gate";
import { RailToggle } from "@/components/layout/rail-toggle";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { HeaderLocation, LocationChipSkeleton } from "@/components/location/header-location";
import { HeaderSearch } from "@/components/search/header-search";
import { getCategoryTree } from "@/server/modules/categories/queries";

/**
 * Global header. Static shell: user-specific pieces (bell, account menu) are
 * Client Components that read the session in the browser, so the header itself
 * prerenders and never blocks the page on a session lookup. It hides while scrolling
 * down and returns on scroll up (AutoHideHeader).
 */
export function SiteHeader() {
  return (
    <AutoHideHeader className="sticky top-0 z-40 border-b bg-card/90 backdrop-blur transition-transform duration-200 ease-out supports-[backdrop-filter]:bg-card/75 data-hidden:-translate-y-full motion-reduce:transition-none">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-2 px-3 sm:px-4">
        <Suspense fallback={<span className="size-10 lg:hidden" />}>
          <HeaderMenu />
        </Suspense>
        <RailGate>
          <RailToggle />
        </RailGate>
        <Logo />
        <div className="ml-2 hidden md:block">
          <Suspense fallback={<LocationChipSkeleton />}>
            <HeaderLocation />
          </Suspense>
        </div>
        <div className="mx-2 hidden max-w-xl flex-1 md:block lg:mx-6">
          <Suspense fallback={<div className="h-10 w-full rounded-full border bg-muted/50" />}>
            <HeaderSearch />
          </Suspense>
        </div>
        <div className="flex-1 md:hidden" />
        <div className="flex items-center gap-1 sm:gap-1.5">
          <NotificationBell />
          <ThemeToggle />
          <Suspense fallback={<AccountMenu />}>
            <AccountMenuWithChannel />
          </Suspense>
        </div>
      </div>
      {/* Phones: location + search on a second row so neither gets squeezed. */}
      <div className="flex items-center gap-2 border-t bg-card/90 px-3 py-2 md:hidden">
        <Suspense fallback={<LocationChipSkeleton />}>
          <HeaderLocation compact />
        </Suspense>
        <Suspense fallback={null}>
          <HeaderSearch className="flex-1" />
        </Suspense>
      </div>
    </AutoHideHeader>
  );
}

async function HeaderMenu() {
  const tree = await getCategoryTree();
  return <MobileMenu categories={tree.map(({ id, slug, name, icon }) => ({ id, slug, name, icon }))} />;
}

/** Owners get "Business dashboard" in their menu. Reads the session → inside Suspense. */
async function AccountMenuWithChannel() {
  const viewer = await getViewer();
  const [channel, actor] = viewer
    ? await Promise.all([getOwnChannelSummary(viewer.id), loadActor(viewer.id)])
    : [null, null];
  return <AccountMenu channelHandle={channel?.handle ?? null} canModerate={Boolean(actor && isStaff(actor))} />;
}
