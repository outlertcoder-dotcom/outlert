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

/** In the compact rail, primary items stack icon over a small label (YouTube mini-guide). */
const miniItemClass =
  "in-data-[rail=collapsed]:flex-col in-data-[rail=collapsed]:gap-1 in-data-[rail=collapsed]:px-1 in-data-[rail=collapsed]:py-3 in-data-[rail=collapsed]:text-[11px]";

/** Hidden while the rail is compact. */
const fullOnly = "in-data-[rail=collapsed]:hidden";

/**
 * Desktop left rail (YouTube-style), hidden below the lg breakpoint (phones/tablets use
 * the header's slide-in menu). The header's RailToggle switches it between full (w-60)
 * and compact (w-20) by setting `data-rail="collapsed"` on <html>.
 */
export function SideRail() {
  return (
    <aside
      id="side-rail"
      className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 scrollbar-subtle overflow-x-hidden overflow-y-auto border-r bg-sidebar px-3 py-4 transition-[width,top,height] duration-200 in-data-[header=hidden]:top-0 in-data-[header=hidden]:h-dvh ease-out in-data-[rail=collapsed]:w-20 in-data-[rail=collapsed]:px-1.5 motion-reduce:transition-none lg:block"
    >
      <nav aria-label="Primary" className="flex flex-col gap-1">
        {primaryNav.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            match={item.match}
            className={`${itemClass} ${miniItemClass}`}
            activeClassName={activeClass}
          >
            <item.icon className="size-5 shrink-0" aria-hidden />
            <span className="truncate in-data-[rail=collapsed]:max-w-full">{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className={fullOnly}>
        <div className="my-4 h-px bg-border" />
        <p className="px-3 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Browse</p>
        <Suspense fallback={<RailCategoriesSkeleton />}>
          <RailCategories />
        </Suspense>
      </div>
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
