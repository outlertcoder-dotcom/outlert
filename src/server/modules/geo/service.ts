import "server-only";
import { boundingBox, distanceMiles, formatPlace, regionForAddress, type LatLng } from "@/lib/geo";
import { POSTAL_SEARCH_COUNTRIES } from "@/config/countries";
import { db } from "@/server/db/client";
import { matchCityByName, nearestCity, searchCities, type CityOption } from "./cities";

export type Place = {
  city: string;
  /** Stored region: US state code, else the province / emirate name. */
  region: string | null;
  regionName: string | null;
  countryCode: string;
  postalCode: string | null;
  cityId: number | null;
  lat: number;
  lng: number;
};

/** "Austin, TX" / "Abu Dhabi, UAE" (see formatPlace). */
export const placeLabel = (p: Pick<Place, "city" | "region" | "countryCode">) => formatPlace(p);

const fromCity = (c: CityOption): Place => ({
  city: c.name,
  region: regionForAddress({ countryCode: c.countryCode, admin1Code: c.regionCode, admin1Name: c.region }),
  regionName: c.region,
  countryCode: c.countryCode,
  postalCode: null,
  cityId: c.id,
  lat: c.lat,
  lng: c.lng,
});

const toPlace = (r: { placeName: string; adminCode1: string | null; adminName1: string | null; countryCode: string; postalCode: string; latitude: unknown; longitude: unknown }): Place => ({
  city: r.placeName,
  region: r.adminCode1,
  regionName: r.adminName1,
  countryCode: r.countryCode,
  postalCode: r.postalCode,
  cityId: null,
  lat: Number(r.latitude),
  lng: Number(r.longitude),
});

export async function lookupPostalCode(countryCode: string, postalCode: string): Promise<Place | null> {
  const code = countryCode === "US" ? postalCode.trim().slice(0, 5) : postalCode.trim().toUpperCase();
  const row = await db.postalCode.findUnique({ where: { countryCode_postalCode: { countryCode: countryCode.toUpperCase(), postalCode: code } } });
  return row ? toPlace(row) : null;
}

/** Centre of a city named in an old free-text address: the City row, else the average of its postal codes. */
export async function lookupCity(countryCode: string, city: string, region?: string | null): Promise<Place | null> {
  const match = await matchCityByName(countryCode, city, region);
  if (match) return fromCity(match);
  const rows = await db.postalCode.findMany({
    where: {
      countryCode: countryCode.toUpperCase(),
      placeName: { equals: city.trim(), mode: "insensitive" },
      ...(region ? { adminCode1: { equals: region.trim(), mode: "insensitive" } } : {}),
    },
    take: 200,
  });
  if (rows.length === 0) return null;
  const lat = rows.reduce((s, r) => s + Number(r.latitude), 0) / rows.length;
  const lng = rows.reduce((s, r) => s + Number(r.longitude), 0) / rows.length;
  return { ...toPlace(rows[0]!), postalCode: null, lat, lng };
}

/**
 * Buyer location search (header chip): cities of the chosen country from the City table, or a
 * ZIP / postal code where we have postal data (US). Accent-insensitive; biggest cities first.
 */
export async function searchPlaces(query: string, countryCode = "US", limit = 8): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const cc = countryCode.toUpperCase();
  if (POSTAL_SEARCH_COUNTRIES.has(cc) && (/^\d{3,5}$/.test(q) || /^[A-Za-z]\d[A-Za-z]/.test(q))) {
    const rows = await db.postalCode.findMany({ where: { countryCode: cc, postalCode: { startsWith: q.toUpperCase() } }, take: limit, orderBy: { postalCode: "asc" } });
    return rows.map(toPlace);
  }
  const cities = await searchCities(cc, q, limit);
  if (cities.length > 0 || !POSTAL_SEARCH_COUNTRIES.has(cc)) return cities.map((c) => fromCity(c));
  return searchPostalPlaces(cc, q, limit);
}

/** Fallback before the city list is imported: place names from postal-code data, one per city + region. */
async function searchPostalPlaces(countryCode: string, q: string, limit: number): Promise<Place[]> {
  const [cityPart, regionPart] = q.split(",").map((s) => s.trim());
  const rows = await db.postalCode.findMany({
    where: {
      countryCode,
      placeName: { startsWith: cityPart, mode: "insensitive" },
      ...(regionPart ? { adminCode1: { startsWith: regionPart, mode: "insensitive" } } : {}),
    },
    orderBy: [{ placeName: "asc" }, { postalCode: "asc" }],
    take: 300,
  });
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(`${r.placeName}|${r.adminCode1}`, [...(groups.get(`${r.placeName}|${r.adminCode1}`) ?? []), r]);
  return [...groups.values()]
    .sort((a, b) => b.length - a.length) // bigger cities (more ZIPs) first
    .slice(0, limit)
    .map((g) => ({
      ...toPlace(g[0]!),
      postalCode: null,
      lat: g.reduce((s, r) => s + Number(r.latitude), 0) / g.length,
      lng: g.reduce((s, r) => s + Number(r.longitude), 0) / g.length,
    }));
}

/** Reverse geocode for "Use my current location" and IP locations: nearest city, else nearest postal code. */
export async function nearestPlace(point: LatLng): Promise<Place | null> {
  const city = await nearestCity(point);
  if (city) return fromCity(city);
  const box = boundingBox(point, 35);
  const rows = await db.postalCode.findMany({
    where: { latitude: { gte: box.minLat, lte: box.maxLat }, longitude: { gte: box.minLng, lte: box.maxLng } },
    take: 500,
  });
  let best: (typeof rows)[number] | null = null;
  let bestD = Infinity;
  for (const r of rows) {
    const d = distanceMiles(point, { lat: Number(r.latitude), lng: Number(r.longitude) });
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? toPlace(best) : null;
}

/** Coordinates for a free-text address (no city chosen from the list): postal code first, then city name. */
export async function geocodeAddress(a: { postalCode?: string | null; city?: string | null; region?: string | null; countryCode: string }): Promise<LatLng | null> {
  if (a.postalCode) {
    const p = await lookupPostalCode(a.countryCode, a.postalCode);
    if (p) return { lat: p.lat, lng: p.lng };
  }
  if (a.city) {
    const c = await lookupCity(a.countryCode, a.city, a.region);
    if (c) return { lat: c.lat, lng: c.lng };
  }
  return null;
}

/** How far a map pin may be from the chosen city's centre (metro areas, suburbs). */
export const MAX_PIN_DISTANCE_MI = 62; // ≈ 100 km

/**
 * Where an address sits, in order of precision: the seller's map pin → the chosen city's
 * centre → the postal code's centre → nothing (never a guess beyond that).
 */
export async function resolveCoordinates(a: { pin?: LatLng | null; city?: LatLng | null; postalCode?: string | null; countryCode: string }): Promise<{ coords: LatLng | null; source: "pin" | "city" | "postal" | null }> {
  if (a.pin) return { coords: a.pin, source: "pin" };
  if (a.city) return { coords: a.city, source: "city" };
  if (a.postalCode) {
    const p = await lookupPostalCode(a.countryCode, a.postalCode);
    if (p) return { coords: { lat: p.lat, lng: p.lng }, source: "postal" };
  }
  return { coords: null, source: null };
}
