import type { AdminPermission } from "@/generated/prisma/enums";

/** Admin sections, each gated by a permission (OWNER passes every gate). `owner` = owner-only. */
export type AdminNavItem = { href: string; label: string; icon: string; permission?: AdminPermission; owner?: boolean; description?: string };

export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin", label: "Overview", icon: "layout-dashboard" },
  { href: "/admin/moderation", label: "Review queue", icon: "shield-check", permission: "DEALS_MODERATE", description: "New and edited deals waiting for a decision." },
  { href: "/admin/reviews", label: "Flagged reviews", icon: "star", permission: "DEALS_MODERATE", description: "Deal reviews members flagged: remove or keep." },
  { href: "/admin/reports", label: "Reports", icon: "flag", permission: "REPORTS_REVIEW", description: "What members reported, grouped by deal or channel." },
  { href: "/admin/appeals", label: "Appeals", icon: "scale", permission: "APPEALS_DECIDE", description: "Members asking us to reconsider a decision." },
  { href: "/admin/verifications", label: "Verification", icon: "badge-check", permission: "VERIFICATIONS_DECIDE", description: "Businesses asking for the verified badge." },
  { href: "/admin/deals", label: "Deals", icon: "tag", permission: "DEALS_REMOVE", description: "Find any deal; remove or restore it." },
  { href: "/admin/channels", label: "Channels", icon: "store", permission: "CHANNELS_REVIEW", description: "Trust levels, verification and suspensions." },
  { href: "/admin/users", label: "Members", icon: "users", permission: "USERS_VIEW", description: "Find accounts, warn, suspend or reinstate." },
  { href: "/admin/categories", label: "Categories", icon: "folder-tree", permission: "CATEGORIES_MANAGE", description: "Rename, reorder and hide categories." },
  { href: "/admin/analytics", label: "Analytics", icon: "bar-chart-3", permission: "ANALYTICS_VIEW", description: "Growth and engagement across Outlert." },
  { href: "/admin/audit", label: "Audit log", icon: "scroll-text", permission: "AUDIT_VIEW", description: "Every sensitive change, who made it and when." },
  { href: "/admin/team", label: "Team", icon: "user-cog", owner: true, description: "Admins and what each one can do." },
  { href: "/admin/settings", label: "Settings", icon: "settings", owner: true, description: "Moderation thresholds and data retention." },
];
