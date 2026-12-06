import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { lookupCacheControl } from "@/lib/cache-control";
import { jsonError } from "@/server/api";
import { clientIp } from "@/server/http";
import { searchCities } from "@/server/modules/geo/cities";
import { enforceRateLimit } from "@/server/ratelimit";

const params = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  q: z.string().trim().max(60).default(""),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/**
 * GET /api/geo/cities?country=AE&q=abu → { cities: [{ id, name, region, lat, lng, timezone }] }
 * City pickers (sellers, profiles) and the buyer location search. Empty `q` → largest cities.
 * Public, rate-limited, cached at the edge for a day (city data changes only on re-import);
 * empty results only for minutes (see lookupCacheControl).
 */
export async function GET(request: Request) {
  await connection();
  try {
    await enforceRateLimit("geo.cities", clientIp(request));
    const p = params.parse(Object.fromEntries(new URL(request.url).searchParams));
    const cities = await searchCities(p.country, p.q, p.limit);
    return NextResponse.json(
      { cities: cities.map(({ id, name, region, regionCode, countryCode, lat, lng, timezone }) => ({ id, name, region, regionCode, countryCode, lat, lng, timezone })) },
      { headers: { "Cache-Control": lookupCacheControl(cities.length) } },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ cities: [] }, { status: 422 });
    return jsonError(e, "api/geo/cities");
  }
}
