import { Bookmark, Flame, FolderHeart, Tag, Home, LayoutGrid, Search, Sparkles, Store, UserRound, Users, type LucideIcon } from "lucide-react";
import { features } from "./features";

export type NavItem = { href: string; label: string; icon: LucideIcon; match?: "exact" | "prefix" };

/** Primary navigation (left rail on desktop). Filtered by feature flags: no dead links. */
export const primaryNav: NavItem[] = [
  { href: "/", label: "Home", icon: Home, match: "exact" },
  ...(features.auth && features.discovery ? [{ href: "/for-you", label: "For you", icon: Sparkles, match: "exact" as const }] : []),
  ...(features.discovery
    ? [
        { href: "/deals", label: "All deals", icon: Tag, match: "exact" as const },
        { href: "/trending", label: "Trending", icon: Flame, match: "exact" as const },
      ]
    : []),
  ...(features.channels ? [{ href: "/channels", label: "Channels", icon: Store, match: "prefix" as const }] : []),
  ...(features.channels && features.auth ? [{ href: "/dashboard/following", label: "Following", icon: Users }] : []),
  ...(features.auth && features.discovery ? [{ href: "/dashboard/saved", label: "Saved", icon: Bookmark }] : []),
  ...(features.auth && features.discovery ? [{ href: "/dashboard/collections", label: "Collections", icon: FolderHeart }] : []),
  { href: "/categories", label: "Categories", icon: LayoutGrid, match: "prefix" },
];

/** Mobile bottom tab bar (max 5). */
export const mobileTabs: NavItem[] = [
  { href: "/", label: "Home", icon: Home, match: "exact" },
  ...(features.discovery ? [{ href: "/search", label: "Search", icon: Search }] : []),
  { href: "/categories", label: "Categories", icon: LayoutGrid, match: "prefix" },
  ...(features.channels && features.auth ? [{ href: "/dashboard/following", label: "Following", icon: Users }] : []),
  ...(features.auth ? [{ href: "/dashboard", label: "You", icon: UserRound }] : []),
];

/**
 * Areas whose layout renders its own section sidebar (account, business, admin).
 * The global side rail and its toggle are hidden there so only one sidebar shows.
 * `/business/upgrade` sits outside the business shell, so it keeps the global rail.
 */
const SECTION_SHELLS = ["/dashboard", "/admin", "/business"];
const SECTION_SHELL_EXCEPTIONS = ["/business/upgrade"];

export function hasSectionSidebar(pathname: string): boolean {
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  return SECTION_SHELLS.some(under) && !SECTION_SHELL_EXCEPTIONS.some(under);
}

export function isActivePath(pathname: string, item: NavItem): boolean {
  const path = item.href.split("?")[0];
  return item.match === "exact" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}
