"use client";

import { Bell, FolderHeart, LayoutDashboard, Scale, Search, Settings, ShieldCheck, Bookmark, History, Users } from "lucide-react";
import { NavLink } from "@/components/layout/nav-link";

const ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, match: "exact" as const },
  { href: "/dashboard/saved", label: "Saved", icon: Bookmark, match: "prefix" as const },
  { href: "/dashboard/collections", label: "Collections", icon: FolderHeart, match: "prefix" as const },
  { href: "/dashboard/following", label: "Following", icon: Users, match: "prefix" as const },
  { href: "/dashboard/searches", label: "Saved searches", icon: Search, match: "prefix" as const },
  { href: "/dashboard/history", label: "History", icon: History, match: "prefix" as const },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell, match: "prefix" as const },
  { href: "/dashboard/settings", label: "Settings", icon: Settings, match: "prefix" as const },
  { href: "/dashboard/security", label: "Security", icon: ShieldCheck, match: "prefix" as const },
  { href: "/dashboard/standing", label: "Account standing", icon: Scale, match: "prefix" as const },
];

/** Account section navigation: vertical on desktop, scrollable tabs on mobile. */
export function DashboardNav() {
  return (
    <nav aria-label="Account" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:overflow-visible">
      <ul className="flex gap-1 border-b lg:flex-col lg:border-b-0">
        {ITEMS.map((item) => (
          <li key={item.href} className="shrink-0">
            <NavLink
              href={item.href}
              match={item.match}
              className="flex items-center gap-2.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-foreground/75 transition-colors hover:text-foreground lg:rounded-md lg:border-b-0 lg:hover:bg-muted"
              activeClassName="border-primary text-primary lg:bg-primary-soft lg:text-primary-soft-foreground"
            >
              <item.icon className="size-4.5" aria-hidden />
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
