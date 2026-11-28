/**
 * Import postal code centroids from GeoNames (https://download.geonames.org/export/zip/, CC BY 4.0).
 *
 *   pnpm geo:import US            # download + import the US file
 *   pnpm geo:import US CA GB      # several countries
 *   pnpm geo:import --file ./US.zip
 *   pnpm geo:import --fixture     # small offline development fixture
 *   pnpm geo:import --places SA   # countries without a GeoNames postal file: cities/towns only
 *
 * Idempotent: rows are upserted on (countryCode, postalCode). Uses DATABASE_URL_UNPOOLED when set.
 * Attribution: GeoNames data is CC BY 4.0, credited on /about-data (and in docs/DATABASE_SCHEMA.md).
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { unzipSync, strFromU8 } from "fflate";
import ws from "ws";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { GEO_FIXTURE_US } from "../prisma/geo-fixture";

type Row = { countryCode: string; postalCode: string; placeName: string; adminCode1: string | null; adminName1: string | null; latitude: string; longitude: string };

function client() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    neonConfig.webSocketConstructor = ws;
    return new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

/** GeoNames TSV: country, postal, place, admin1 name, admin1 code, admin2…, admin3…, lat, lng, accuracy */
export function parseGeoNames(tsv: string): Row[] {
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const line of tsv.split("\n")) {
    const c = line.split("\t");
    if (c.length < 11) continue;
    const [countryCode, postalCode, placeName, adminName1, adminCode1] = c;
    const lat = c[9];
    const lng = c[10];
    if (!countryCode || !postalCode || !placeName || !lat || !lng) continue;
    const key = `${countryCode}:${postalCode}`;
    if (seen.has(key)) continue; // keep the first (primary) place per code
    seen.add(key);
    rows.push({ countryCode, postalCode, placeName, adminCode1: adminCode1 || null, adminName1: adminName1 || null, latitude: lat, longitude: lng });
  }
  return rows;
}

/**
 * One multi-row INSERT … ON CONFLICT per chunk. (Thousands of separate upserts in one
 * interactive transaction exceed Prisma's 5 s transaction timeout on a remote database.)
 */
async function load(prisma: PrismaClient, rows: Row[]) {
  const CHUNK = 1000;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const values = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(${r.countryCode}, ${r.postalCode}, ${r.placeName}, ${r.adminCode1}, ${r.adminName1}, ${r.latitude}::numeric, ${r.longitude}::numeric)`,
      ),
    );
    await prisma.$executeRaw`
      INSERT INTO "PostalCode" ("countryCode", "postalCode", "placeName", "adminCode1", "adminName1", "latitude", "longitude")
      VALUES ${values}
      ON CONFLICT ("countryCode", "postalCode") DO UPDATE SET
        "placeName" = EXCLUDED."placeName", "adminCode1" = EXCLUDED."adminCode1", "adminName1" = EXCLUDED."adminName1",
        "latitude" = EXCLUDED."latitude", "longitude" = EXCLUDED."longitude"`;
    process.stdout.write(`\r  ${Math.min(i + CHUNK, rows.length)}/${rows.length}`);
  }
  process.stdout.write("\n");
}

/**
 * Countries GeoNames publishes no postal codes for (e.g. Saudi Arabia): import populated
 * places from the general dump instead. Each row gets a synthetic key `~<geonameid>` (never
 * shown: `toPlace` maps it to null, and postal-code search only matches digits/letters).
 * geoname TSV: id, name, ascii, alt, lat, lng, class, code, cc, cc2, admin1, admin2, admin3, admin4, population, …
 */
export function parseGeoNamesPlaces(tsv: string, admin1Names: Map<string, string>): Row[] {
  const rows: Row[] = [];
  for (const line of tsv.split("\n")) {
    const c = line.split("\t");
    if (c.length < 15 || c[6] !== "P") continue;
    // ASCII name ("Riyad al Khabra", not "Riyāḍ al Khabrā’") so people can type it.
    const [id, utf8Name, asciiName, , lat, lng, , code, countryCode, , admin1] = c;
    const name = asciiName || utf8Name;
    const population = Number(c[14]) || 0;
    const important = code === "PPLC" || code!.startsWith("PPLA");
    if (!id || !name || !lat || !lng || !countryCode || (population < 1000 && !important)) continue;
    rows.push({
      countryCode,
      postalCode: `~${id}`,
      placeName: name,
      adminCode1: null, // GeoNames admin1 codes are numeric here ("02"); show the region name instead
      adminName1: admin1Names.get(`${countryCode}.${admin1}`) ?? null,
      latitude: lat,
      longitude: lng,
    });
  }
  return rows;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed for ${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function importPlaces(prisma: PrismaClient, cc: string) {
  console.info(`Importing places for ${cc}…`);
  const admin1 = new Map<string, string>();
  for (const line of strFromU8(await fetchBytes("https://download.geonames.org/export/dump/admin1CodesASCII.txt")).split("\n")) {
    const [key, name] = line.split("\t");
    if (key && name) admin1.set(key, name);
  }
  const files = unzipSync(await fetchBytes(`https://download.geonames.org/export/dump/${cc}.zip`));
  const tsv = files[`${cc}.txt`];
  if (!tsv) throw new Error(`No data file for ${cc}`);
  const rows = parseGeoNamesPlaces(strFromU8(tsv), admin1);
  await load(prisma, rows);
  console.info(`  ${rows.length} places`);
}

export async function loadFixture(prisma: PrismaClient) {
  await load(
    prisma,
    GEO_FIXTURE_US.map(([postalCode, placeName, adminCode1, adminName1, lat, lng]) => ({
      countryCode: "US",
      postalCode,
      placeName,
      adminCode1,
      adminName1,
      latitude: String(lat),
      longitude: String(lng),
    })),
  );
}

async function main() {
  const args = process.argv.slice(2);
  const prisma = client();
  try {
    if (args.includes("--fixture")) {
      console.info("Loading development fixture…");
      await loadFixture(prisma);
      return;
    }
    const placesIdx = args.indexOf("--places");
    if (placesIdx >= 0) {
      for (const cc of args.slice(placesIdx + 1).filter((a) => /^[A-Za-z]{2}$/.test(a))) {
        await importPlaces(prisma, cc.toUpperCase());
      }
      return;
    }
    const fileIdx = args.indexOf("--file");
    const sources: { label: string; bytes: () => Promise<Uint8Array> }[] =
      fileIdx >= 0
        ? [{ label: args[fileIdx + 1]!, bytes: async () => new Uint8Array(await readFile(args[fileIdx + 1]!)) }]
        : args.filter((a) => /^[A-Za-z]{2}$/.test(a)).map((cc) => ({
            label: cc.toUpperCase(),
            bytes: async () => {
              const res = await fetch(`https://download.geonames.org/export/zip/${cc.toUpperCase()}.zip`);
              if (!res.ok) throw new Error(`Download failed for ${cc}: HTTP ${res.status}`);
              return new Uint8Array(await res.arrayBuffer());
            },
          }));
    if (sources.length === 0)
      throw new Error("Usage: pnpm geo:import US [CA ...] | --places SA [...] | --file path.zip | --fixture");
    for (const s of sources) {
      console.info(`Importing ${s.label}…`);
      const files = unzipSync(await s.bytes());
      const tsvName = Object.keys(files).find((n) => n.endsWith(".txt") && !n.toLowerCase().includes("readme"));
      if (!tsvName) throw new Error(`No data file in ${s.label}`);
      const rows = parseGeoNames(strFromU8(files[tsvName]!));
      await load(prisma, rows);
      console.info(`  ${rows.length} postal codes`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.endsWith("import-postal-codes.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
