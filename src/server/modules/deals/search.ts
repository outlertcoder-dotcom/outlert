import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { foldForSearch, formatPlace, US_STATES, type LatLng } from "@/lib/geo";
import { parseQueryPlace } from "@/lib/search/query-place";
import { db } from "@/server/db/client";
import { lookupPostalCode } from "@/server/modules/geo/service";

/**
 * Deal search on Postgres only (no extra service):
 *  - full-text (`searchVector`: title A, item/brand B, description C; English stemming, websearch syntax),
 *  - pg_trgm word similarity for typos and partial words (title, brand, category, shop name),
 *  - places: a ZIP, "in <city>", "<city> <state>" or a well-known city at the end of the query
 *    is looked up in our City / PostalCode tables and used to rank nearby local deals first,
 *    then deals in the same state, then the rest (online deals rank on relevance alone).
 */

/** Same shape as queries.NearArea (kept here to avoid an import cycle). */
export type SearchArea = { center: LatLng; radiusMiles: number; city?: string; region?: string | null };

export type QueryPlaceMatch = {
  /** Words left to match once the place is taken out. Empty = "everything near the place". */
  text: string;
  /** A city or ZIP: ranks by distance and becomes the "near" area. */
  center: (LatLng & { city: string; region: string | null; countryCode: string; label: string }) | null;
  /** A US state on its own ("deals in texas"): ranks deals in that state first. */
  region: { code: string; label: string } | null;
};

/** Cities this big count as a place even without "in" ("pizza austin"); smaller towns need "in" or a state. */
const WEAK_PLACE_MIN_POPULATION = 50_000;

/** Finds the place a search names, if any. Never guesses: unknown places leave the query as typed. */
export async function resolveQueryPlace(q: string): Promise<QueryPlaceMatch> {
  const p = parseQueryPlace(q);
  const none: QueryPlaceMatch = { text: q.trim(), center: null, region: null };

  if (p.zip) {
    const z = await lookupPostalCode("US", p.zip);
    if (!z) return none;
    const label = `${formatPlace({ city: z.city, region: z.region, countryCode: z.countryCode })} ${p.zip}`;
    return {
      text: p.text,
      center: { lat: z.lat, lng: z.lng, city: z.city, region: z.region, countryCode: z.countryCode, label },
      region: null,
    };
  }

  if (p.place.length > 0) {
    const rows = await db.city.findMany({
      where: {
        OR: p.place.map((c) => ({
          asciiName: { equals: foldForSearch(c.name), mode: "insensitive" as const },
          ...(c.stateCode ? { countryCode: "US", admin1Code: c.stateCode } : {}),
        })),
      },
      orderBy: { population: "desc" },
      select: {
        name: true,
        asciiName: true,
        countryCode: true,
        admin1Code: true,
        latitude: true,
        longitude: true,
        population: true,
      },
      take: 40,
    });
    for (const c of p.place) {
      const want = foldForSearch(c.name).toLowerCase();
      const hit = rows.find(
        (r) =>
          r.asciiName.toLowerCase() === want &&
          (!c.stateCode || (r.countryCode === "US" && r.admin1Code === c.stateCode)) &&
          (c.strong || c.stateCode || r.population >= WEAK_PLACE_MIN_POPULATION),
      );
      if (!hit) continue;
      const region = hit.countryCode === "US" ? hit.admin1Code : null;
      const label = formatPlace({ city: hit.name, region, countryCode: hit.countryCode });
      return {
        text: c.text,
        center: {
          lat: Number(hit.latitude),
          lng: Number(hit.longitude),
          city: hit.name,
          region,
          countryCode: hit.countryCode,
          label,
        },
        region: null,
      };
    }
  }

  if (p.stateOnly) {
    const code = p.stateOnly.code;
    return {
      text: p.stateOnly.text,
      center: null,
      region: { code, label: US_STATES.find(([c]) => c === code)?.[1] ?? code },
    };
  }
  return none;
}

const LOCAL = Prisma.sql`d."redemptionMethod" IN ('CONTACT_SELLER', 'IN_STORE')`;

/**
 * Live deals matching `text`, best first (up to 500 ids). With an empty text every live deal matches,
 * ranked by distance to `near` (used for "deals in Austin").
 */
export async function searchDealIds(
  text: string,
  rank: { near?: LatLng | null; region?: string | null } = {},
): Promise<string[]> {
  const t = text.trim().slice(0, 100);
  const near = rank.near ?? null;
  if (!t && !near && !rank.region) return [];

  // Distance (miles) from `near` to the deal's own address, else its shop's address.
  const dist = near
    ? Prisma.sql`3958.8 * 2 * asin(sqrt(
        power(sin(radians((a."latitude"::float8 - ${near.lat}) / 2)), 2)
        + cos(radians(${near.lat})) * cos(radians(a."latitude"::float8))
        * power(sin(radians((a."longitude"::float8 - ${near.lng}) / 2)), 2)))`
    : null;
  const nearScore = dist
    ? Prisma.sql`CASE WHEN ${LOCAL} AND a."latitude" IS NOT NULL THEN 1.5 / (1 + (${dist}) / 10) ELSE 0 END`
    : Prisma.sql`0`;
  const regionScore = rank.region
    ? Prisma.sql`CASE WHEN ${LOCAL} AND a."region" = ${rank.region} THEN 0.4 ELSE 0 END`
    : Prisma.sql`0`;

  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH q AS (SELECT websearch_to_tsquery('english', ${t}) AS tsq, ${t}::text AS t)
    SELECT d."id"
    FROM "Deal" d
    JOIN "Channel" c ON c."id" = d."channelId"
    JOIN "Category" cat ON cat."id" = d."categoryId"
    LEFT JOIN "Category" par ON par."id" = cat."parentId"
    LEFT JOIN "Address" a ON a."id" = COALESCE(d."addressId", c."addressId")
    CROSS JOIN q
    WHERE d."status" = 'PUBLISHED' AND d."deletedAt" IS NULL AND d."isHiddenPendingReview" = false
      AND d."expiresAt" > now()
      AND (
        q.t = ''
        OR d."searchVector" @@ q.tsq
        OR word_similarity(q.t, d."title") > 0.35
        OR d."title" ILIKE '%' || q.t || '%'
        OR word_similarity(q.t, COALESCE(d."itemName", '')) > 0.5
        OR word_similarity(q.t, cat."name") > 0.5
        OR word_similarity(q.t, COALESCE(par."name", '')) > 0.5
        OR similarity(c."name", q.t) > 0.35
        OR c."handle" = lower(q.t)
        OR (${LOCAL} AND lower(a."city") = lower(q.t))
      )
    ORDER BY
      CASE WHEN q.t = '' THEN 0 ELSE
        ts_rank_cd(d."searchVector", q.tsq) * 2
        + word_similarity(q.t, d."title")
        + word_similarity(q.t, COALESCE(d."itemName", '')) * 0.5
        + greatest(word_similarity(q.t, cat."name"), word_similarity(q.t, COALESCE(par."name", ''))) * 0.6
        + similarity(c."name", q.t) * 0.5
      END
      + ${nearScore} + ${regionScore} DESC,
      d."publishedAt" DESC
    LIMIT 500`;
  return rows.map((r) => r.id);
}

export type SearchPlan = {
  ids: string[];
  /** The area to list in: the place the query names, else the viewer's. Null = everywhere. */
  area: SearchArea | null;
  /** Shown above results: "Near Austin, TX (from your search)". */
  place: { label: string; kind: "city" | "state" } | null;
};

/** Typed places widen to 100 mi so nearby towns follow the city itself (they still rank by distance). */
export const QUERY_PLACE_RADIUS_MI = 100;

/**
 * One search, as the listing and saved-search alerts run it: resolve the place in the query,
 * pick the area, rank the ids.
 */
export async function planSearch(
  q: string,
  viewerArea: SearchArea | null,
  f: { scope?: "near" | "everywhere"; radius?: number } = {},
): Promise<SearchPlan> {
  const m = await resolveQueryPlace(q);
  if (m.center) {
    const area: SearchArea | null =
      f.scope === "everywhere"
        ? null
        : {
            center: { lat: m.center.lat, lng: m.center.lng },
            radiusMiles: f.radius ?? QUERY_PLACE_RADIUS_MI,
            city: m.center.city,
            region: m.center.region,
          };
    const ids = await searchDealIds(m.text, { near: m.center, region: m.center.region });
    return { ids, area, place: { label: m.center.label, kind: "city" } };
  }
  if (m.region) {
    // A whole state: list everywhere (the viewer may be elsewhere) and rank that state's local deals first.
    const ids = await searchDealIds(m.text, { region: m.region.code });
    return { ids, area: null, place: { label: m.region.label, kind: "state" } };
  }
  const ids = await searchDealIds(m.text, { near: viewerArea?.center ?? null, region: viewerArea?.region ?? null });
  return { ids, area: viewerArea, place: null };
}
