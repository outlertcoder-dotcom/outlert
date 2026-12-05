import type { NotificationType } from "@/generated/prisma/enums";

export type NotificationChannelPrefs = { inApp: boolean; email: boolean; push: boolean };

/**
 * Defaults per type when the user hasn't set a preference.
 * `locked` channels cannot be turned off (security alerts are always delivered in-app).
 */
export const NOTIFICATION_DEFAULTS: Record<
  NotificationType,
  NotificationChannelPrefs & {
    label: string;
    description: string;
    lockedInApp?: boolean;
    audience: "member" | "business" | "staff" | "all";
  }
> = {
  NEW_DEAL_FROM_FOLLOWED: {
    inApp: true,
    email: false,
    push: false,
    label: "New deals from channels you follow",
    description: "When a channel you follow publishes a deal.",
    audience: "member",
  },
  SAVED_DEAL_EXPIRING: {
    inApp: true,
    email: false,
    push: false,
    label: "Saved deals ending soon",
    description: "24 hours before a saved deal expires.",
    audience: "member",
  },
  INTEREST_MATCH: {
    inApp: true,
    email: false,
    push: false,
    label: "Deals matching your interests",
    description: "A short digest of new deals in categories you like.",
    audience: "member",
  },
  NEW_REVIEW: {
    inApp: true,
    email: false,
    push: false,
    label: "New reviews",
    description: "When someone reviews one of your deals.",
    audience: "business",
  },
  NEW_FOLLOWER: {
    inApp: true,
    email: false,
    push: false,
    label: "New followers",
    description: "When someone follows your channel.",
    audience: "business",
  },
  DEAL_APPROVED: {
    inApp: true,
    email: true,
    push: false,
    label: "Deal approved",
    description: "When a deal you submitted is approved and live.",
    audience: "business",
  },
  DEAL_REJECTED: {
    inApp: true,
    email: true,
    push: false,
    label: "Deal needs changes",
    description: "When a deal is rejected, with the reason.",
    audience: "business",
  },
  DEAL_REMOVED: {
    inApp: true,
    email: true,
    push: false,
    label: "Deal removed",
    description: "When moderators remove one of your deals.",
    audience: "business",
  },
  MODERATION_WARNING: {
    inApp: true,
    email: true,
    push: false,
    label: "Moderation notices",
    description: "Warnings and account actions.",
    audience: "all",
    lockedInApp: true,
  },
  VERIFICATION_DECISION: {
    inApp: true,
    email: true,
    push: false,
    label: "Verification updates",
    description: "When your business verification is decided.",
    audience: "business",
  },
  SECURITY_ALERT: {
    inApp: true,
    email: true,
    push: false,
    label: "Security alerts",
    description: "Password changes and new sign-ins.",
    audience: "all",
    lockedInApp: true,
  },
  SYSTEM_ANNOUNCEMENT: {
    inApp: true,
    email: false,
    push: false,
    label: "Product announcements",
    description: "Important platform updates.",
    audience: "all",
  },
  REPORT_UPDATE: {
    inApp: true,
    email: false,
    push: false,
    label: "Updates on your reports",
    description: "When we've reviewed something you reported.",
    audience: "member",
  },
  MODERATION_QUEUE: {
    inApp: true,
    email: true,
    push: false,
    label: "Deals waiting for review",
    description: "When deals enter the review queue, and a daily reminder while any wait over 12 hours.",
    audience: "staff",
  },
};

export type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  /** Same-site path the notification opens, e.g. "/deals/abc-123". */
  href?: string;
  data?: Record<string, unknown>;
  /** Stable key that makes the notification idempotent per user (e.g. `expiring:<dealId>:2026-11-20`). */
  dedupeKey?: string;
};

export type NotificationDTO = {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};
