import { getViewerLocation } from "@/server/modules/geo/viewer-location";
import { LocationPicker } from "./location-picker";

/** Server wrapper: resolves the viewer's location (cookies/headers) — render inside <Suspense>. */
export async function HeaderLocation({ compact }: { compact?: boolean }) {
  const { location, everywhere } = await getViewerLocation();
  const label = location ? [location.city, location.region ?? (location.countryCode !== "US" ? location.countryCode : null)].filter(Boolean).join(", ") : null;
  return <LocationPicker compact={compact} state={{ label, source: location?.source ?? null, everywhere, countryCode: location?.countryCode ?? null }} />;
}

export function LocationChipSkeleton() {
  return <span className="inline-block h-9 w-32 animate-pulse rounded-full bg-muted" aria-hidden />;
}
