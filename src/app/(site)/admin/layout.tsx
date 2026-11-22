import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { ADMIN_NAV } from "@/config/admin-nav";
import { getViewer, loadActor } from "@/server/auth/guards";
import { hasPermission, isOwner, isStaff } from "@/server/auth/permissions";
import { adminBadges } from "@/server/modules/admin/badges";

/** Admin shell. Every page also checks its own permission (layouts aren't a security boundary). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row lg:gap-8">
      <aside className="lg:sticky lg:top-24 lg:w-52 lg:shrink-0 lg:self-start">
        <p className="mb-2 hidden px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:block">Admin</p>
        <Suspense fallback={null}>
          <Nav />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

async function Nav() {
  const viewer = await getViewer();
  const actor = viewer ? await loadActor(viewer.id) : null;
  if (!actor || !isStaff(actor)) return null;
  const badges = await adminBadges(actor);
  const items = ADMIN_NAV.filter((i) => (i.owner ? isOwner(actor) : !i.permission || hasPermission(actor, i.permission))).map((i) => ({ ...i, badge: badges[i.href] }));
  return <AdminNav items={items} />;
}
