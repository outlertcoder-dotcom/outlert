import "server-only";
import { connection } from "next/server";
import { distanceUnit } from "@/lib/geo";
import type { Filters } from "@/lib/deals/filters";
import { getViewer } from "@/server/auth/guards";
import { getViewerLocation, type ViewerLocation } from "@/server/modules/geo/viewer-location";
import type { NearArea } from "./queries";

export const DEFAULT_NEAR_RADIUS_MI = 50;

export type DiscoveryContext = {
  viewerId: string | null;
  location: ViewerLocation | null;
  everywhere: boolean;
  unit: "mi" | "km";
  /** Request time (ms) — passed to cards so server and client agree on "ends in". */
  now: number;
  locationLabel: string | null;
};

/** Per-request discovery inputs. Reads cookies/headers/session → call inside <Suspense>. */
export async function getDiscoveryContext(): Promise<DiscoveryContext> {
  await connection();
  const [viewer, { location, everywhere }] = await Promise.all([getViewer(), getViewerLocation()]);
  return {
    viewerId: viewer?.id ?? null,
    location,
    everywhere,
    unit: distanceUnit(location?.countryCode),
    now: Date.now(),
    locationLabel: location ? [location.city, location.region ?? (location.countryCode !== "US" ? location.countryCode : null)].filter(Boolean).join(", ") : null,
  };
}

/** The near-area for a listing: none when browsing everywhere or location unknown. */
export function areaFor(ctx: DiscoveryContext, f: Pick<Filters, "scope" | "radius"> = {}): NearArea | null {
  if (!ctx.location || f.scope === "everywhere" || (ctx.everywhere && f.scope !== "near")) return null;
  return { center: { lat: ctx.location.lat, lng: ctx.location.lng }, radiusMiles: f.radius ?? DEFAULT_NEAR_RADIUS_MI, city: ctx.location.city, region: ctx.location.region };
}
