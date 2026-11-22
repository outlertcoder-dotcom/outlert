/**
 * Shared query fragments. Repositories spread these into `where` clauses so the
 * soft-delete and visibility rules live in one place.
 */
export const notDeleted = { deletedAt: null } as const;

/** Deals a buyer may see in feeds and search (expiry checked at query time). */
export function publicDealWhere(now: Date = new Date()) {
  return {
    deletedAt: null,
    status: "PUBLISHED" as const,
    isHiddenPendingReview: false,
    channel: { status: "ACTIVE" as const, deletedAt: null },
    AND: [
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ],
  };
}
