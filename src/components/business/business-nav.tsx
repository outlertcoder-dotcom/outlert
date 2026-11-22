"use client";

import { BadgeCheck, BarChart3, ExternalLink, LayoutDashboard, Settings, Tag, Users } from "lucide-react";
import { NavLink } from "@/components/layout/nav-link";

const ITEMS = [
  { href: "/business/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/business/deals", label: "Deals", icon: Tag },
  { href: "/business/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/business/channel-settings", label: "Channel settings", icon: Settings },
  { href: "/business/followers", label: "Followers", icon: Users },
  { href: "/business/verification", label: "Verification", icon: BadgeCheck },
];

export function BusinessNav({ handle }: { handle?: string }) {
  return (
    <nav aria-label="Business" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:overflow-visible">
      <ul className="flex gap-1 border-b lg:flex-col lg:border-b-0">
        {ITEMS.map((item) => (
          <li key={item.href} className="shrink-0">
            <NavLink
              href={item.href}
              match="prefix"
              className="flex items-center gap-2.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-foreground/75 transition-colors hover:text-foreground lg:rounded-md lg:border-b-0 lg:hover:bg-muted"
              activeClassName="border-primary text-primary lg:bg-primary-soft lg:text-primary-soft-foreground"
            >
              <item.icon className="size-4.5" aria-hidden />
              {item.label}
            </NavLink>
          </li>
        ))}
        {handle ? (
          <li className="shrink-0 lg:mt-2 lg:border-t lg:pt-2">
            <a href={`/channels/${handle}`} className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-foreground/75 hover:text-foreground lg:rounded-md lg:hover:bg-muted">
              <ExternalLink className="size-4.5" aria-hidden /> View channel
            </a>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
