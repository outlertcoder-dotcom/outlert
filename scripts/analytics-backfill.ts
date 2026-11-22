/**
 * Recompute daily analytics rollups from raw events.
 *   pnpm analytics:backfill --days 31
 * Safe to re-run (each day is recomputed and overwritten).
 */
import "dotenv/config";
import { toDay } from "../src/lib/analytics/range";
import { rollupDay } from "../src/server/modules/analytics/rollup";

const i = process.argv.indexOf("--days");
const days = Math.min(400, Math.max(1, Number(i > -1 ? process.argv[i + 1] : 31) || 31));
(async () => {
  for (let d = days - 1; d >= 0; d--) {
    const day = toDay(new Date(Date.now() - d * 86_400_000));
    const r = await rollupDay(day);
    process.stdout.write(`\r${day}: ${r.deals} deals, ${r.channels} channels   `);
  }
  console.info(`\n✓ rolled up ${days} days`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
