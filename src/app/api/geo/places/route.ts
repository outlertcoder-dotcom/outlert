import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { lookupCacheControl } from "@/lib/cache-control";
import { isAppError } from "@/lib/errors";
import { clientIp } from "@/server/http";
import { placeLabel, searchPlaces } from "@/server/modules/geo/service";
import { enforceRateLimit } from "@/server/ratelimit";

/** GET /api/geo/places?q=aus&country=US — location picker autocomplete (public, rate-limited). */
export async function GET(request: Request) {
  await connection();
  try {
    await enforceRateLimit("geo.lookup", clientIp(request));
    const params = z
      .object({ q: z.string().trim().min(2).max(60), country: z.string().regex(/^[A-Z]{2}$/).default("US") })
      .parse(Object.fromEntries(new URL(request.url).searchParams));
    const places = await searchPlaces(params.q, params.country);
    return NextResponse.json(
      { places: places.map((p) => ({ ...p, label: placeLabel(p) })) },
      { headers: { "Cache-Control": lookupCacheControl(places.length) } },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ places: [] });
    if (isAppError(e)) return NextResponse.json({ error: e.code }, { status: e.status });
    console.error("[api/geo/places]", e);
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
