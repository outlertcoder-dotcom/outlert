import Link from "next/link";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { NavLink } from "@/components/layout/nav-link";
import { Skeleton } from "@/components/ui/skeleton";
import { primaryNav } from "@/config/nav";
import { getCategoryTree } from "@/server/modules/categories/queries";

const itemClass =
  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground";
const activeClass = "bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft";

/** Desktop left rail (YouTube-style). Hidden below the lg breakpoint. */
export function SideRail() {
  return (
    <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 overflow-y-auto border-r bg-sidebar px-3 py-4 lg:block">
      <nav aria-label="Primary" className="flex flex-col gap-1">
        {primaryNav.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            match={item.match}
            className={itemClass}
            activeClassName={activeClass}
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="my-4 h-px bg-border" />
      <p className="px-3 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Browse</p>
      <Suspense fallback={<RailCategoriesSkeleton />}>
        <RailCategories />
      </Suspense>
    </aside>
  );
}

async function RailCategories() {
  const tree = await getCategoryTree();
  return (
    <nav aria-label="Categories" className="flex flex-col gap-0.5">
      {tree.map((c) => (
        <NavLink key={c.id} href={`/categories/${c.slug}`} className={itemClass} activeClassName={activeClass}>
          <CategoryIcon icon={c.icon} className="size-4.5 text-muted-foreground" />
          <span className="truncate">{c.name}</span>
        </NavLink>
      ))}
      <Link href="/categories" className="px-3 py-2 text-sm font-medium text-primary hover:underline">
        All categories
      </Link>
    </nav>
  );
}

function RailCategoriesSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-3" role="status" aria-label="Loading categories">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-6 w-full" />
      ))}
    </div>
  );
}
