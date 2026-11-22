/**
 * Pure geography helpers (safe on client and server).
 * Distances use the haversine formula on a spherical Earth: accurate to ~0.5%,
 * plenty for "deals near you".
 */
export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_MI = 3958.7613;
const KM_PER_MI = 1.609344;

/** Countries that use miles on road signs. Everyone else gets kilometres. */
const MILE_COUNTRIES = new Set(["US", "GB", "LR", "MM", "PR", "GU", "VI", "AS", "MP"]);

export function distanceUnit(countryCode: string | null | undefined): "mi" | "km" {
  return MILE_COUNTRIES.has((countryCode ?? "US").toUpperCase()) ? "mi" : "km";
}

const toRad = (d: number) => (d * Math.PI) / 180;

export function distanceMiles(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Axis-aligned box that contains the circle (pre-filter for an index; refine with distanceMiles). */
export function boundingBox(center: LatLng, radiusMiles: number) {
  const dLat = radiusMiles / 69.0;
  const cos = Math.max(Math.cos(toRad(center.lat)), 0.01);
  const dLng = radiusMiles / (69.172 * cos);
  return {
    minLat: Math.max(-90, center.lat - dLat),
    maxLat: Math.min(90, center.lat + dLat),
    minLng: Math.max(-180, center.lng - dLng),
    maxLng: Math.min(180, center.lng + dLng),
  };
}

/** "0.4 mi", "3.2 mi", "18 mi" (or km). */
export function formatDistance(miles: number, unit: "mi" | "km"): string {
  const v = unit === "km" ? miles * KM_PER_MI : miles;
  if (v < 0.1) return `< 0.1 ${unit}`;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${unit}`;
}

/** Search radii tried in order when nearby results are thin. */
export const RADIUS_STEPS_MI = [25, 50, 100] as const;

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}
