/**
 * Link addresses saved before the City table existed (cityId empty) to their GeoNames city.
 *
 *   pnpm geo:backfill-cities            # dry run: prints what would change, writes nothing
 *   pnpm geo:backfill-cities --apply    # writes the changes
 *
 * Only exact name matches in the address's country (any case/accents, narrowed by region) that
 * resolve to exactly one city are linked — the same rule the channel-settings picker uses to
 * pre-select a city. On a match the address gets the canonical name and region; coordinates are
 * filled from the city centre only when the address has none (map pins are never overwritten).
 * Safe to re-run. Cached channel/deal pages pick the change up when their cache expires.
 */
import { config as loadEnv } from "dotenv";

async function main() {
  loadEnv({ quiet: true });
  const apply = process.argv.includes("--apply");
  const { db } = await import("../src/server/db/client");
  const { matchCityByName } = await import("../src/server/modules/geo/cities");
  const { regionForAddress } = await import("../src/lib/geo");

  const rows = await db.address.findMany({
    where: { cityId: null },
    select: { id: true, city: true, region: true, countryCode: true, latitude: true },
    orderBy: { createdAt: "asc" },
  });
  let linked = 0;
  let unmatched = 0;
  for (const a of rows) {
    const c = await matchCityByName(a.countryCode, a.city, a.region);
    if (!c) {
      unmatched++;
      console.info(`  no single match: ${a.countryCode} "${a.city}"${a.region ? ` (${a.region})` : ""}`);
      continue;
    }
    const region = regionForAddress({ countryCode: c.countryCode, admin1Code: c.regionCode, admin1Name: c.region });
    console.info(`  ${a.countryCode} "${a.city}" → ${c.name}${region ? `, ${region}` : ""} (#${c.id})`);
    if (apply) {
      await db.address.update({
        where: { id: a.id },
        data: { cityId: c.id, city: c.name, region, ...(a.latitude === null ? { latitude: c.lat, longitude: c.lng } : {}) },
      });
    }
    linked++;
  }
  console.info(`\n${apply ? "Linked" : "Would link"} ${linked} of ${rows.length} addresses; ${unmatched} left as typed.${apply ? "" : " Re-run with --apply to write."}`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
