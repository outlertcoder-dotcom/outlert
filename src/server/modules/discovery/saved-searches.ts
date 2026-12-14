import "server-only";
import { DEAL_TYPE_LABELS, filtersToQuery, parseFilters, type Filters } from "@/lib/deals/filters";
import { AppError } from "@/lib/errors";
import { db } from "@/server/db/client";
import { DEFAULT_NEAR_RADIUS_MI } from "@/server/modules/deals/context";
import { buildDealWhere, type NearArea } from "@/server/modules/deals/queries";
import { planSearch } from "@/server/modules/deals/search";
import { notify } from "@/server/modules/notifications/service";

/*
 * Saved searches with alerts (Phase 9). A member saves the current filters;
 * an hourly job looks for deals published since the last check and sends one
 * in-app notification per search per day at most ("4 new deals for “bike”").
 */

export const MAX_SAVED = 25;

/** Only the filters that define *what* matches (not paging or sort). */
export function normaliseQuery(f: Filters) {
  return filtersToQuery({ ...f, page: undefined, sort: undefined });
}

export function describe(f: Filters, categoryName?: string | null) {
  const parts = [
    f.q ? `“${f.q}”` : null,
    categoryName ?? null,
    f.type ? DEAL_TYPE_LABELS[f.type] : null,
    f.how === "local" ? "local" : f.how === "online" ? "online" : null,
    f.minDiscount ? `${f.minDiscount}%+ off` : null,
    f.maxPrice !== undefined ? `under $${f.maxPrice}` : null,
  ].filter(Boolean);
  return (parts.join(" · ") || "All deals").slice(0, 120);
}

export async function saveSearch(
  userId: string,
  raw: Record<string, string | undefined>,
  place: { lat: number; lng: number; label: string | null } | null,
) {
  const f = parseFilters(raw);
  const query = normaliseQuery(f);
  if (!query) throw new AppError("VALIDATION", "Search for something or pick a filter first.");
  const existing = await db.savedSearch.findUnique({
    where: { userId_query: { userId, query } },
    select: { id: true },
  });
  if (existing) return { id: existing.id, duplicate: true };
  if ((await db.savedSearch.count({ where: { userId } })) >= MAX_SAVED)
    throw new AppError("CONFLICT", `You can save up to ${MAX_SAVED} searches.`);
  const cat = f.category ? await db.category.findUnique({ where: { slug: f.category }, select: { name: true } }) : null;
  const near = f.scope !== "everywhere" && place;
  const s = await db.savedSearch.create({
    data: {
      userId,
      query,
      label: describe(f, cat?.name),
      latitude: near ? place.lat : null,
      longitude: near ? place.lng : null,
      placeLabel: near ? place.label : null,
    },
    select: { id: true },
  });
  return { id: s.id, duplicate: false };
}

export async function listSavedSearches(userId: string) {
  const rows = await db.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    href: `/search${r.query}`,
    placeLabel: r.placeLabel,
    alerts: r.alerts,
    lastNotifiedAt: r.lastNotifiedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function isSaved(userId: string, f: Filters) {
  const query = normaliseQuery(f);
  if (!query) return false;
  return Boolean(await db.savedSearch.findUnique({ where: { userId_query: { userId, query } }, select: { id: true } }));
}

export async function setAlerts(userId: string, id: string, alerts: boolean) {
  const { count } = await db.savedSearch.updateMany({
    where: { id, userId },
    data: { alerts, lastCheckedAt: new Date() },
  });
  if (!count) throw new AppError("NOT_FOUND");
}

export async function deleteSavedSearch(userId: string, id: string) {
  const { count } = await db.savedSearch.deleteMany({ where: { id, userId } });
  if (!count) throw new AppError("NOT_FOUND");
}

/** Cron: check saved searches for newly published matches. */
export async function runSearchAlerts(now = new Date(), batch = 500) {
  const due = await db.savedSearch.findMany({
    where: {
      alerts: true,
      lastCheckedAt: { lt: new Date(now.getTime() - 50 * 60_000) },
      user: { deletedAt: null, status: "ACTIVE" },
    },
    orderBy: { lastCheckedAt: "asc" },
    take: batch,
  });
  let notified = 0;
  for (const s of due) {
    const f = parseFilters(Object.fromEntries(new URLSearchParams(s.query)));
    const area: NearArea | null =
      s.latitude !== null && s.longitude !== null
        ? {
            center: { lat: Number(s.latitude), lng: Number(s.longitude) },
            radiusMiles: f.radius ?? DEFAULT_NEAR_RADIUS_MI,
          }
        : null;
    // Same search as the results page: a place named in the query replaces the saved location.
    const plan = f.q ? await planSearch(f.q, area, f) : null;
    const where = await buildDealWhere(f, plan ? plan.area : area, now);
    const textIds = plan ? plan.ids : null;
    const count = await db.deal.count({
      where: {
        AND: [where, { publishedAt: { gt: s.lastCheckedAt, lte: now } }, ...(textIds ? [{ id: { in: textIds } }] : [])],
      },
    });
    const sentToday = s.lastNotifiedAt && now.getTime() - s.lastNotifiedAt.getTime() < 20 * 3_600_000;
    if (count > 0 && !sentToday) {
      await notify({
        userId: s.userId,
        type: "INTEREST_MATCH",
        title: `${count} new ${count === 1 ? "deal" : "deals"} for ${s.label}`.slice(0, 160),
        body: s.placeLabel ? `Near ${s.placeLabel}.` : undefined,
        href: `/search${filtersToQuery({ ...f, sort: "newest" })}`,
        dedupeKey: `search:${s.id}:${now.toISOString().slice(0, 10)}`,
      }).catch(() => undefined);
      notified++;
      await db.savedSearch.update({ where: { id: s.id }, data: { lastCheckedAt: now, lastNotifiedAt: now } });
    } else if (count === 0 || !sentToday) {
      await db.savedSearch.update({ where: { id: s.id }, data: { lastCheckedAt: now } });
    }
    // When already notified today, keep lastCheckedAt so tomorrow's alert includes today's later deals.
  }
  return { checked: due.length, notified };
}
