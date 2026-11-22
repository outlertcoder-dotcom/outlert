import type { AdminPermission, ModerationActionType, ReportReason } from "@/generated/prisma/enums";

/*
 * Trust & safety vocabulary shared by the report dialog, the admin queues and the
 * "Account standing" page. Pure, so it is unit-tested and safe on the client.
 */

export const REPORT_REASONS: Record<ReportReason, { label: string; help: string }> = {
  FRAUD: { label: "Scam or fraud", help: "Asks for payment up front, fake seller, or tries to steal information." },
  FAKE_PRODUCT: { label: "Counterfeit or fake item", help: "Replica, knock-off or not what it claims to be." },
  MISLEADING_DISCOUNT: { label: "Misleading price or discount", help: "The “original” price is made up or the deal price isn't real." },
  SPAM: { label: "Spam or repeated posts", help: "The same deal posted again and again, or unrelated promotion." },
  INAPPROPRIATE: { label: "Prohibited or offensive", help: "Weapons, drugs, adult content, hate or harassment." },
  BROKEN_LINK: { label: "Link doesn't work", help: "The link is broken or goes somewhere unrelated." },
  SUSPICIOUS_BUSINESS: { label: "Suspicious business", help: "The business doesn't seem to exist or impersonates another." },
  EXPIRED_NOT_MARKED: { label: "Deal has ended", help: "Sold out or no longer available but still listed." },
  OTHER: { label: "Something else", help: "Tell us what's wrong in the details." },
};

/** Reasons a moderator can give when removing a live deal (shown to the seller). */
export const REMOVAL_REASONS = {
  SCAM: "This deal was removed because it shows signs of a scam or fraud.",
  COUNTERFEIT: "This deal was removed because the item appears to be counterfeit.",
  MISLEADING: "This deal was removed because its price or discount is misleading.",
  PROHIBITED: "This deal was removed because the item or service isn't allowed on Outlert.",
  SPAM: "This deal was removed as spam or a repeated post.",
  ENDED: "This deal was removed because it is no longer available.",
  OTHER: "This deal was removed for breaking Outlert's listing rules.",
} as const;
export type RemovalReason = keyof typeof REMOVAL_REASONS;
export const REMOVAL_LABEL: Record<RemovalReason, string> = { SCAM: "Scam or fraud", COUNTERFEIT: "Counterfeit item", MISLEADING: "Misleading price or discount", PROHIBITED: "Prohibited item or service", SPAM: "Spam or repeated post", ENDED: "No longer available", OTHER: "Other rule violation" };

/** Reasons for account or channel actions (shown to the member). */
export const ACCOUNT_REASONS = {
  SCAM: "Scam or fraud",
  COUNTERFEIT: "Selling counterfeit items",
  REPEATED_VIOLATIONS: "Repeated rule violations",
  SPAM: "Spam",
  IMPERSONATION: "Impersonating a person or business",
  ABUSE: "Harassment or abusive behaviour",
  OTHER: "Breaking Outlert's rules",
} as const;
export type AccountReason = keyof typeof ACCOUNT_REASONS;

/** Suspension lengths offered to moderators. `null` = until reinstated. */
export const SUSPENSION_DAYS = [1, 3, 7, 30, null] as const;
export type SuspensionDays = (typeof SUSPENSION_DAYS)[number];
export const suspensionLabel = (d: SuspensionDays) => (d === null ? "Until reinstated" : d === 1 ? "1 day" : `${d} days`);

/** Actions a member may appeal, and how they read on the standing page. */
export const APPEALABLE: Partial<Record<ModerationActionType, string>> = {
  REMOVE_DEAL: "Deal removed",
  REJECT_DEAL: "Deal rejected",
  WARN_USER: "Warning",
  SUSPEND_CHANNEL: "Channel suspended",
  CHANGE_TRUST_LEVEL: "Channel restricted",
  REVOKE_VERIFICATION: "Verification removed",
};

export const ACTION_LABEL: Record<ModerationActionType, string> = {
  APPROVE_DEAL: "Deal approved",
  REJECT_DEAL: "Deal rejected",
  REMOVE_DEAL: "Deal removed",
  RESTORE_DEAL: "Deal restored",
  WARN_USER: "Warning",
  SUSPEND_USER: "Account suspended",
  REINSTATE_USER: "Account reinstated",
  SUSPEND_CHANNEL: "Channel suspended",
  REINSTATE_CHANNEL: "Channel reinstated",
  CHANGE_TRUST_LEVEL: "Trust level changed",
  VERIFY_CHANNEL: "Channel verified",
  REVOKE_VERIFICATION: "Verification removed",
  DISMISS_REPORT: "Report dismissed",
};

/**
 * Whether an action can still be appealed. Trust changes are only appealable
 * when they restricted the channel; approvals/restorations never are.
 */
export function isAppealable(
  a: { type: ModerationActionType; createdAt: Date; metadata?: unknown },
  windowDays: number,
  now = new Date(),
): boolean {
  if (!(a.type in APPEALABLE)) return false;
  if (a.type === "CHANGE_TRUST_LEVEL" && (a.metadata as { to?: string } | null)?.to !== "RESTRICTED") return false;
  return now.getTime() - a.createdAt.getTime() <= windowDays * 86_400_000;
}

/** A suspension is in force when the status says so and any end date is still ahead. */
export function isSuspensionActive(u: { status: string; suspendedUntil: Date | null }, now = new Date()): boolean {
  if (u.status === "BANNED") return true;
  if (u.status !== "SUSPENDED") return false;
  return !u.suspendedUntil || u.suspendedUntil > now;
}

/** Plain-language names for admin permissions (team page). */
export const PERMISSION_INFO: Record<AdminPermission, { label: string; help: string }> = {
  DEALS_MODERATE: { label: "Review deals", help: "Approve or reject deals waiting for review." },
  REPORTS_REVIEW: { label: "Handle reports", help: "Read reports, close them and warn members." },
  DEALS_REMOVE: { label: "Remove deals", help: "Remove or restore any deal." },
  USERS_VIEW: { label: "See members", help: "Search accounts and see their history." },
  USERS_SUSPEND: { label: "Suspend members", help: "Suspend, close or reinstate accounts." },
  CHANNELS_REVIEW: { label: "Manage channels", help: "See channels and change trust levels." },
  CHANNELS_SUSPEND: { label: "Suspend channels", help: "Hide a channel and its deals." },
  VERIFICATIONS_DECIDE: { label: "Verify businesses", help: "Give or remove the verified badge." },
  APPEALS_DECIDE: { label: "Decide appeals", help: "Uphold or overturn other admins' decisions." },
  CATEGORIES_MANAGE: { label: "Manage categories", help: "Rename, hide and reorder categories." },
  ANALYTICS_VIEW: { label: "See analytics", help: "Platform-wide numbers." },
  ANALYTICS_EXPORT: { label: "Export analytics", help: "Download CSV files (includes viewing)." },
  AUDIT_VIEW: { label: "Read audit log", help: "See every sensitive change." },
};
