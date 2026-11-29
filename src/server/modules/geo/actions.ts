"use server";

import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { formatPlace } from "@/lib/geo";
import { runAction } from "@/server/actions";
import { clientIp } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { nearestPlace } from "./service";
import { LOCATION_COOKIE, type LocationCookie } from "./viewer-location";

const ONE_YEAR = 60 * 60 * 24 * 365;

async function writeCookie(value: LocationCookie) {
  (await cookies()).set(LOCATION_COOKIE, JSON.stringify(value), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.BETTER_AUTH_URL?.startsWith("https:") ?? false,
    path: "/",
    maxAge: ONE_YEAR,
  });
}

async function ipKey() {
  return clientIp(new Request("http://x", { headers: await headers() }));
}

const placeSchema = z.object({
  city: z.string().trim().min(1).max(80),
  region: z.string().trim().max(80).nullable(),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
});

/** The visitor picked a place from search results. Only affects their own view. */
export async function setLocationAction(input: unknown) {
  return runAction(placeSchema, input, async (p) => {
    await enforceRateLimit("geo.lookup", await ipKey());
    await writeCookie({ v: 1, city: p.city, region: p.region, cc: p.countryCode, lat: p.lat, lng: p.lng });
    refresh();
    return p;
  });
}

/** Browser geolocation → nearest known city. Coordinates are rounded to ~1 km before storing. */
export async function setLocationFromCoordsAction(input: unknown) {
  return runAction(z.object({ lat: z.number().gte(-90).lte(90), lng: z.number().gte(-180).lte(180) }), input, async ({ lat, lng }) => {
    await enforceRateLimit("geo.lookup", await ipKey());
    const place = await nearestPlace({ lat, lng });
    if (!place) throw new AppError("NOT_FOUND", "We don't have deals mapped near you yet. Try searching for a city.");
    const r = (n: number) => Math.round(n * 100) / 100;
    await writeCookie({ v: 1, city: place.city, region: place.region, cc: place.countryCode, lat: r(lat), lng: r(lng) });
    refresh();
    return { city: place.city, region: place.region, label: formatPlace(place) };
  });
}

export async function setEverywhereAction() {
  return runAction(z.object({}), {}, async () => {
    await writeCookie({ v: 1, everywhere: true });
    refresh();
  });
}

/** Forget the choice: go back to profile / approximate location. */
export async function resetLocationAction() {
  return runAction(z.object({}), {}, async () => {
    (await cookies()).delete(LOCATION_COOKIE);
    refresh();
  });
}
