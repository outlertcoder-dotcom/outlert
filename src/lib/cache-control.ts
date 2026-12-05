/**
 * Cache-Control for public lookup APIs (cities, places). Results are cached at the edge for a day,
 * but an empty result only for a few minutes: an empty answer is often temporary (data not imported
 * yet, an import in progress) and a day-long cache would hide the fix until someone purges the CDN.
 */
export function lookupCacheControl(resultCount: number): string {
  return resultCount > 0 ? "public, max-age=3600, s-maxage=86400" : "public, max-age=60, s-maxage=300";
}
