import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { boundingBox, distanceMiles, foldForSearch, regionForAddress, type LatLng } from "@/lib/geo";
import { db } from "@/server/db/client";

/**
 * Cities (GeoNames, imported by `pnpm geo:import-cities`). One source for every city
 * picker, the buyer location search and reverse geocoding, in any country.
 */
export type CityOption = {
  id: number;
  name: string;
  /** State / province / emirate name, for display ("Texas", "Sindh", "Abu Dhabi"). */
  region: string | null;
  /** GeoNames admin1 code: the state code in the US ("TX"). */
  regionCode: string | null;
  countryCode: string;
  lat: number;
  lng: number;
  timezone: string;
};

type CityRow = { id: number; name: string; countryCode: string; admin1Code: string | null; admin1Name: string | null; latitude: unknown; longitude: unknown; timezone: string };
const citySelect = { id: true, name: true, countryCode: true, admin1Code: true, admin1Name: true, latitude: true, longitude: true, timezone: true } as const;

export function toCityOption(c: CityRow): CityOption {
  return { id: c.id, name: c.name, region: c.admin1Name ?? c.admin1Code, regionCode: c.admin1Code, countryCode: c.countryCode, lat: Number(c.latitude), lng: Number(c.longitude), timezone: c.timezone };
}

/** What an address stores for a chosen city: canonical name, region (US state code), centroid. */
export function addressFieldsFromCity(c: CityRow) {
  return { cityId: c.id, city: c.name, region: regionForAddress(c), countryCode: c.countryCode, lat: Number(c.latitude), lng: Number(c.longitude) };
}

const likeSafe = (s: string) => s.replace(/[\\%_]/g, "");

/** Largest cities first: the picker's list before anything is typed. */
export async function topCities(countryCode: string, limit = 20): Promise<CityOption[]> {
  const rows = await db.city.findMany({ where: { countryCode: countryCode.toUpperCase() }, orderBy: { population: "desc" }, take: limit, select: citySelect });
  return rows.map(toCityOption);
}

/**
 * Picker search inside one country. Name prefix matches first (accent-insensitive, biggest
 * first), then word / alternate-name / fuzzy (trigram) matches. "Austin, TX" narrows by region.
 */
export async function searchCities(countryCode: string, query: string, limit = 20): Promise<CityOption[]> {
  const cc = countryCode.toUpperCase();
  const [cityPart = "", regionPart = ""] = query.split(",").map((s) => likeSafe(foldForSearch(s)));
  if (cityPart.length === 0) return topCities(cc, limit);
  const regionFilter = regionPart ? Prisma.sql`AND ("admin1Code" ILIKE ${`${regionPart}%`} OR "admin1Name" ILIKE ${`${regionPart}%`})` : Prisma.empty;

  const prefix = await db.$queryRaw<CityRow[]>`
    SELECT "id", "name", "countryCode", "admin1Code", "admin1Name", "latitude", "longitude", "timezone"
    FROM "City"
    WHERE "countryCode" = ${cc} AND ("asciiName" ILIKE ${`${cityPart}%`} OR "name" ILIKE ${`${cityPart}%`}) ${regionFilter}
    ORDER BY "population" DESC
    LIMIT ${limit}`;
  if (prefix.length >= limit || cityPart.length < 2) return prefix.map(toCityOption);

  const exclude = prefix.length ? Prisma.sql`AND "id" NOT IN (${Prisma.join(prefix.map((r) => r.id))})` : Prisma.empty;
  const rest = await db.$queryRaw<CityRow[]>`
    SELECT "id", "name", "countryCode", "admin1Code", "admin1Name", "latitude", "longitude", "timezone"
    FROM "City"
    WHERE "countryCode" = ${cc} ${exclude} ${regionFilter}
      AND ("asciiName" ILIKE ${`%${cityPart}%`}
        OR (',' || coalesce("altNames", '') || ',') ILIKE ${`%,${cityPart}%`}
        OR similarity("asciiName", ${cityPart}) > 0.3)
    ORDER BY
      CASE WHEN "asciiName" ILIKE ${`% ${cityPart}%`} THEN 0 WHEN (',' || coalesce("altNames", '') || ',') ILIKE ${`%,${cityPart}%`} THEN 1 ELSE 2 END,
      similarity("asciiName", ${cityPart}) DESC,
      "population" DESC
    LIMIT ${limit - prefix.length}`;
  return [...prefix, ...rest].map(toCityOption);
}

export async function getCity(id: number): Promise<CityOption | null> {
  const row = await db.city.findUnique({ where: { id }, select: citySelect });
  return row ? toCityOption(row) : null;
}

/** The City row behind an address's cityId, checked against the address country. */
export async function requireCityIn(countryCode: string, cityId: number, field = "cityId") {
  const row = await db.city.findUnique({ where: { id: cityId }, select: citySelect });
  if (!row || row.countryCode !== countryCode.toUpperCase()) {
    throw new AppError("VALIDATION", "Choose your city from the list", { fieldErrors: { [field]: ["Choose your city from the list"] } });
  }
  return row;
}

export async function countryHasCities(countryCode: string): Promise<boolean> {
  return (await db.city.count({ where: { countryCode: countryCode.toUpperCase() }, take: 1 })) > 0;
}

/**
 * For old free-text addresses: the city with this exact name (any case or accents) in the
 * country, optionally narrowed by region. Returns it only when there is exactly one, so the
 * picker never guesses between two Springfields.
 */
export async function matchCityByName(countryCode: string, name: string, region?: string | null): Promise<CityOption | null> {
  const n = name.trim();
  if (!n) return null;
  const rows = await db.city.findMany({
    where: {
      countryCode: countryCode.toUpperCase(),
      OR: [{ name: { equals: n, mode: "insensitive" } }, { asciiName: { equals: foldForSearch(n), mode: "insensitive" } }],
    },
    select: citySelect,
    take: 10,
  });
  let hits = rows;
  if (hits.length > 1 && region?.trim()) {
    const r = region.trim().toLowerCase();
    hits = rows.filter((c) => c.admin1Code?.toLowerCase() === r || c.admin1Name?.toLowerCase() === r);
  }
  return hits.length === 1 ? toCityOption(hits[0]!) : null;
}

/** Reverse geocode: the nearest city within `maxMiles` (bigger cities win near-ties). */
export async function nearestCity(point: LatLng, maxMiles = 35): Promise<CityOption | null> {
  const box = boundingBox(point, maxMiles);
  const rows = await db.city.findMany({
    where: { latitude: { gte: box.minLat, lte: box.maxLat }, longitude: { gte: box.minLng, lte: box.maxLng } },
    select: { ...citySelect, population: true },
    take: 2000,
  });
  let best: (typeof rows)[number] | null = null;
  let bestScore = Infinity;
  for (const r of rows) {
    const d = distanceMiles(point, { lat: Number(r.latitude), lng: Number(r.longitude) });
    if (d > maxMiles) continue;
    // A 5,000-person town 1 mile away shouldn't beat the city you're standing in.
    const score = d / (1 + Math.log10(Math.max(r.population, 1000) / 1000));
    if (score < bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best ? toCityOption(best) : null;
}
