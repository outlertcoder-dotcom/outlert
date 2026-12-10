import { MobileTabBar } from "@/components/layout/mobile-tab-bar";
import { RailGate } from "@/components/layout/rail-gate";
import { SideRail } from "@/components/layout/side-rail";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

/** Public site chrome: header, desktop rail, mobile tab bar. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <div className="flex">
        <RailGate>
          <SideRail />
        </RailGate>
        <div className="flex min-h-[calc(100dvh-4rem)] min-w-0 flex-1 flex-col">
          <main id="main" className="flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-7 md:pb-14 lg:px-10 xl:px-12">
            <div className="mx-auto w-full max-w-[1760px]">{children}</div>
          </main>
          <SiteFooter />
        </div>
      </div>
      <MobileTabBar />
    </>
  );
}
