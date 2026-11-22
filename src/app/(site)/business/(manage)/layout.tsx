import { Suspense } from "react";
import { BusinessNav } from "@/components/business/business-nav";
import { getViewer } from "@/server/auth/guards";
import { getOwnChannelSummary } from "@/server/modules/channels/service";

/** Business area shell. Pages authenticate themselves (requireChannelOwnerPage) inside Suspense. */
export default function BusinessLayout({ children }: LayoutProps<"/business">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 lg:flex-row lg:gap-10">
      <aside className="lg:sticky lg:top-24 lg:w-52 lg:shrink-0 lg:self-start">
        <p className="mb-2 hidden px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:block">Your business</p>
        <Suspense fallback={<BusinessNav />}>
          <NavWithHandle />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

async function NavWithHandle() {
  const viewer = await getViewer();
  const channel = viewer ? await getOwnChannelSummary(viewer.id) : null;
  return <BusinessNav handle={channel?.handle} />;
}
