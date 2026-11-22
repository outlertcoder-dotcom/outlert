import { DashboardNav } from "@/components/dashboard/dashboard-nav";

/** Account area shell. Each page authenticates itself inside Suspense (requireUserPage). */
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 lg:flex-row lg:gap-10">
      <aside className="lg:sticky lg:top-24 lg:w-52 lg:shrink-0 lg:self-start">
        <p className="mb-2 hidden px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:block">
          Your account
        </p>
        <DashboardNav />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
