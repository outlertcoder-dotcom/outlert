"use client";

import { BarChart3, BadgeCheck, FileWarning, Flag, FolderTree, LayoutDashboard, Scale, ScrollText, Settings, ShieldCheck, Star, Store, Tag, UserCog, Users, type LucideIcon } from "lucide-react";
import { NavLink } from "@/components/layout/nav-link";

const ICONS: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  "shield-check": ShieldCheck,
  "bar-chart-3": BarChart3,
  flag: Flag,
  tag: Tag,
  users: Users,
  store: Store,
  "scroll-text": ScrollText,
  settings: Settings,
  "user-cog": UserCog,
  "badge-check": BadgeCheck,
  "file-warning": FileWarning,
  scale: Scale,
  "folder-tree": FolderTree,
  star: Star,
};

export function AdminNav({ items }: { items: { href: string; label: string; icon: string; badge?: number }[] }) {
  return (
    <nav aria-label="Admin" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:overflow-visible">
      <ul className="flex gap-1 border-b lg:flex-col lg:border-b-0">
        {items.map((item) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          return (
            <li key={item.href} className="shrink-0">
              <NavLink
                href={item.href}
                match={item.href === "/admin" ? "exact" : "prefix"}
                className="flex items-center gap-2.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-foreground/75 transition-colors hover:text-foreground lg:rounded-md lg:border-b-0 lg:hover:bg-muted"
                activeClassName="border-primary text-primary lg:bg-primary-soft lg:text-primary-soft-foreground"
              >
                <Icon className="size-4.5" aria-hidden />
                <span className="flex-1">{item.label}</span>
                {item.badge ? <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">{item.badge}</span> : null}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
