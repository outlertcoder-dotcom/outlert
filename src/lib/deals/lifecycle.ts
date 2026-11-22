import type { DealStatus } from "@/generated/prisma/enums";

/**
 * Deal lifecycle (pure; unit-tested). Who may move a deal between states:
 *
 *   DRAFT ──submit──► PENDING_REVIEW ──approve──► PUBLISHED ──pause──► PAUSED
 *     │                 │  └─reject──► REJECTED     │  ▲                │
 *     └──publish (trusted / clean)──────────────────┘  └────resume──────┘
 *   PUBLISHED/PAUSED ──(expiry passes)──► EXPIRED ──renew──► PUBLISHED | PENDING_REVIEW
 *   most states ──archive──► ARCHIVED ──restore──► DRAFT
 *   PUBLISHED/PAUSED/PENDING ──remove (moderator)──► REMOVED ──restore (moderator)──► PUBLISHED
 *
 * "submit" resolves to PUBLISHED or PENDING_REVIEW by the moderation decision (moderation.ts).
 */
export type SellerAction = "submit" | "withdraw" | "pause" | "resume" | "archive" | "restore" | "renew" | "delete" | "edit";
export type ModeratorAction = "approve" | "reject" | "remove" | "reinstate";

const SELLER: Record<SellerAction, readonly DealStatus[]> = {
  submit: ["DRAFT", "REJECTED"],
  withdraw: ["PENDING_REVIEW"],
  pause: ["PUBLISHED"],
  resume: ["PAUSED"],
  archive: ["DRAFT", "PUBLISHED", "PAUSED", "EXPIRED", "REJECTED"],
  restore: ["ARCHIVED"],
  renew: ["EXPIRED"],
  // Removed deals are kept as moderation evidence; pending ones must be withdrawn first.
  delete: ["DRAFT", "PUBLISHED", "PAUSED", "EXPIRED", "REJECTED", "ARCHIVED"],
  edit: ["DRAFT", "PENDING_REVIEW", "PUBLISHED", "PAUSED", "EXPIRED", "REJECTED"],
};

const MODERATOR: Record<ModeratorAction, readonly DealStatus[]> = {
  approve: ["PENDING_REVIEW"],
  reject: ["PENDING_REVIEW"],
  remove: ["PENDING_REVIEW", "PUBLISHED", "PAUSED", "EXPIRED"],
  reinstate: ["REMOVED"],
};

export function canSeller(action: SellerAction, status: DealStatus): boolean {
  return SELLER[action].includes(status);
}
export function canModerator(action: ModeratorAction, status: DealStatus): boolean {
  return MODERATOR[action].includes(status);
}

/** Actions to offer in the seller UI for a deal in `status` (ordered by usefulness). */
export function sellerActionsFor(status: DealStatus): SellerAction[] {
  const order: SellerAction[] = ["edit", "submit", "renew", "resume", "pause", "withdraw", "restore", "archive", "delete"];
  return order.filter((a) => canSeller(a, status));
}

export const STATUS_LABEL: Record<DealStatus, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "In review",
  PUBLISHED: "Live",
  PAUSED: "Paused",
  EXPIRED: "Expired",
  REJECTED: "Needs changes",
  ARCHIVED: "Archived",
  REMOVED: "Removed",
};

/** One-line explanation shown to the seller next to the status. */
export const STATUS_HELP: Record<DealStatus, string> = {
  DRAFT: "Only you can see it. Publish when it's ready.",
  PENDING_REVIEW: "Our team is checking it. Most reviews finish within a few hours.",
  PUBLISHED: "Visible to buyers and in search.",
  PAUSED: "Hidden from buyers until you resume it.",
  EXPIRED: "Its end date passed. Renew it with a new end date to show it again.",
  REJECTED: "It wasn't approved. Fix what the note says and submit again.",
  ARCHIVED: "Stored away. Restore it to drafts to reuse it.",
  REMOVED: "Removed by moderators for breaking the rules. You can appeal from Account standing.",
};

/** Statuses buyers can see (expired deals stay reachable by link, flagged). */
export const PUBLIC_STATUSES: readonly DealStatus[] = ["PUBLISHED"];

/** Changes that need a fresh moderation decision when a live deal is edited. */
export const MATERIAL_FIELDS = ["title", "description", "itemName", "originalPrice", "dealPrice", "offerKind", "offerSummary", "couponCode", "externalUrl", "affiliateUrl", "redemptionMethod", "images"] as const;
