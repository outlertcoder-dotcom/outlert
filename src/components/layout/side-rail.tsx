import { Store } from "lucide-react";
import Link from "next/link";
import { NavLink } from "@/components/layout/nav-link";
import { primaryNav } from "@/config/nav";

const itemClass =
  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground";
const activeClass = "bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft";

/** In the compact rail, primary items stack icon over a small label (YouTube mini-guide). */
const miniItemClass =
  "in-data-[rail=collapsed]:flex-col in-data-[rail=collapsed]:gap-1 in-data-[rail=collapsed]:px-1 in-data-[rail=collapsed]:py-3 in-data-[rail=collapsed]:text-[11px]";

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
      <Link
        href="/business/upgrade"
        className="mt-6 block rounded-xl border p-4 text-sm transition-colors hover:border-foreground/25 in-data-[rail=collapsed]:hidden"
      >
        <span className="flex items-center gap-2 font-semibold">
          <Store className="size-4 text-primary" aria-hidden /> Own a shop?
        </span>
        <span className="mt-1 block text-muted-foreground">Post your deals free and reach buyers nearby.</span>
      </Link>
    </aside>
  );
}
