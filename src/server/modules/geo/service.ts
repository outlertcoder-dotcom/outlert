import "server-only";
import { boundingBox, distanceMiles, type LatLng } from "@/lib/geo";
import { db } from "@/server/db/client";

export type Place = {
  city: string;
  region: string | null;
  regionName: string | null;
  countryCode: string;
  postalCode: string | null;
  lat: number;
  lng: number;
};

export const placeLabel = (p: Pick<Place, "city" | "region" | "countryCode">) =>
  [p.city, p.region ?? (p.countryCode !== "US" ? p.countryCode : null)].filter(Boolean).join(", ");

const toPlace = (r: { placeName: string; adminCode1: string | null; adminName1: string | null; countryCode: string; postalCode: string; latitude: unknown; longitude: unknown }): Place => ({
  city: r.placeName,
  region: r.adminCode1,
  regionName: r.adminName1,
  countryCode: r.countryCode,
  // Rows imported from GeoNames places (no postal code) use a synthetic "~<id>" key: never expose it.
  postalCode: r.postalCode.startsWith("~") ? null : r.postalCode,
  lat: Number(r.latitude),
  lng: Number(r.longitude),
});

export async function lookupPostalCode(countryCode: string, postalCode: string): Promise<Place | null> {
  const code = countryCode === "US" ? postalCode.trim().slice(0, 5) : postalCode.trim().toUpperCase();
  const row = await db.postalCode.findUnique({ where: { countryCode_postalCode: { countryCode: countryCode.toUpperCase(), postalCode: code } } });
  return row ? toPlace(row) : null;
}

/** Centre of a city (average of its postal code centroids). */
export async function lookupCity(countryCode: string, city: string, region?: string | null): Promise<Place | null> {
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
  const first = rows[0]!;
  return { ...toPlace(first), postalCode: null, lat, lng };
}

/** Picker autocomplete: a ZIP/postal code, or city names starting with the query. */
export async function searchPlaces(query: string, countryCode = "US", limit = 8): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  if (/^\d{3,5}$/.test(q) || /^[A-Za-z]\d[A-Za-z]/.test(q)) {
    const rows = await db.postalCode.findMany({ where: { countryCode, postalCode: { startsWith: q.toUpperCase() } }, take: limit, orderBy: { postalCode: "asc" } });
    return rows.map(toPlace);
  }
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
  // One entry per city+region, positioned at the average of its postal codes.
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.placeName}|${r.adminCode1}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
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

/** Reverse geocode: nearest known postal code centroid to a point (within ~35 miles). */
export async function nearestPlace(point: LatLng): Promise<Place | null> {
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

/** Coordinates for a stored address: postal code first, then city. */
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
