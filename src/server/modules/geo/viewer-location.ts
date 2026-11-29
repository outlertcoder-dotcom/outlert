import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { isValidLatLng, regionForAddress } from "@/lib/geo";
import { getViewer } from "@/server/auth/guards";
import { db } from "@/server/db/client";
import { lookupPostalCode, nearestPlace } from "./service";

/**
 * Where should "near you" be? First match wins:
 *   1. "chosen"   – the visitor picked a place (cookie), or explicitly chose "Everywhere"
 *   2. "profile"  – signed-in user's home city (or saved postal code)
 *   3. "ip"       – approximate city from the hosting edge (Vercel geolocation headers)
 *   4. null       – unknown: show deals from everywhere and offer the picker
 * Reads cookies/headers, so call it inside <Suspense>.
 */
export const LOCATION_COOKIE = "outlert_loc";

export type ViewerLocation = {
  city: string;
  region: string | null;
  countryCode: string;
  lat: number;
  lng: number;
  source: "chosen" | "profile" | "ip";
};
export type LocationState = { location: ViewerLocation | null; everywhere: boolean };

export const cookieSchema = z.union([
  z.object({ v: z.literal(1), everywhere: z.literal(true) }),
  z.object({
    v: z.literal(1),
    city: z.string().min(1).max(80),
    region: z.string().max(80).nullable(),
    cc: z.string().regex(/^[A-Z]{2}$/),
    lat: z.number().gte(-90).lte(90),
    lng: z.number().gte(-180).lte(180),
  }),
]);
export type LocationCookie = z.infer<typeof cookieSchema>;

export function parseLocationCookie(raw: string | undefined): LocationCookie | null {
  if (!raw) return null;
  try {
    const parsed = cookieSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Vercel edge geolocation headers (absent locally). */
export function locationFromHeaders(h: Headers): Omit<ViewerLocation, "source"> | null {
  const lat = Number(h.get("x-vercel-ip-latitude"));
  const lng = Number(h.get("x-vercel-ip-longitude"));
  const country = h.get("x-vercel-ip-country");
  const cityRaw = h.get("x-vercel-ip-city");
  if (!isValidLatLng(lat, lng) || !country || !cityRaw) return null;
  let city = cityRaw;
  try {
    city = decodeURIComponent(cityRaw);
  } catch {
    /* keep raw */
  }
  return { city, region: h.get("x-vercel-ip-country-region"), countryCode: country.toUpperCase(), lat, lng };
}

export const getViewerLocation = cache(async (): Promise<LocationState> => {
  const jar = await cookies();
  const chosen = parseLocationCookie(jar.get(LOCATION_COOKIE)?.value);
  if (chosen && "everywhere" in chosen) return { location: null, everywhere: true };
  if (chosen) {
    return { everywhere: false, location: { city: chosen.city, region: chosen.region, countryCode: chosen.cc, lat: chosen.lat, lng: chosen.lng, source: "chosen" } };
  }

  const viewer = await getViewer();
  if (viewer) {
    const u = await db.user.findUnique({ where: { id: viewer.id }, select: { postalCode: true, countryCode: true, cityRef: { select: { name: true, countryCode: true, admin1Code: true, admin1Name: true, latitude: true, longitude: true } } } });
    if (u?.cityRef) {
      const c = u.cityRef;
      return { everywhere: false, location: { city: c.name, region: regionForAddress(c), countryCode: c.countryCode, lat: Number(c.latitude), lng: Number(c.longitude), source: "profile" } };
    }
    if (u?.postalCode) {
      const p = await lookupPostalCode(u.countryCode, u.postalCode);
      if (p) return { everywhere: false, location: { city: p.city, region: p.region, countryCode: p.countryCode, lat: p.lat, lng: p.lng, source: "profile" } };
    }
  }

  const fromIp = locationFromHeaders(await headers());
  if (fromIp) {
    // Prefer our canonical city name for the same point when we know it.
    const near = await nearestPlace(fromIp);
    return {
      everywhere: false,
      location: near
        ? { city: near.city, region: near.region, countryCode: near.countryCode, lat: fromIp.lat, lng: fromIp.lng, source: "ip" }
        : { ...fromIp, source: "ip" },
    };
  }
  return { location: null, everywhere: false };
});
