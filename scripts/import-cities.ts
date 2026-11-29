/**
 * Import cities from GeoNames (https://download.geonames.org/export/dump/, CC BY 4.0).
 *
 *   pnpm geo:import-cities AE PK US          # these countries (cities with ≥ 5,000 people)
 *   pnpm geo:import-cities ALL               # every country (~55k cities)
 *   pnpm geo:import-cities US --source 15000 # the smaller export (≥ 15,000 people)
 *   pnpm geo:import-cities ALL --file ./cities5000.zip --admin1 ./admin1CodesASCII.txt   # offline copies
 *   pnpm geo:import-cities --fixture         # small offline fixture for dev/CI (prisma/city-fixture.ts)
 *
 * Idempotent: rows are upserted on the GeoNames id. Uses DATABASE_URL_UNPOOLED when set.
 * Also removes the legacy "~<id>" rows that the old `geo:import --places` mode put in PostalCode.
 * Attribution: "Geodata © GeoNames (CC BY 4.0)" on the Privacy page.
 */
import { readFile } from "node:fs/promises";
import { neonConfig } from "@neondatabase/serverless";
import { config as loadEnv } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { strFromU8, unzipSync } from "fflate";
import ws from "ws";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { CITY_FIXTURE } from "../prisma/city-fixture";

export type CityRow = {
  id: number;
  countryCode: string;
  name: string;
  asciiName: string;
  altNames: string | null;
  admin1Code: string | null;
  admin1Name: string | null;
  latitude: string;
  longitude: string;
  population: number;
  timezone: string;
};

function client() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    neonConfig.webSocketConstructor = ws;
    return new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

/** admin1CodesASCII.txt: "AE.01\tAbu Dhabi\tAbu Dhabi\t292969" → "AE.01" → "Abu Dhabi". */
export function parseAdmin1(txt: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of txt.split("\n")) {
    const [key, name] = line.replace(/\r$/, "").split("\t");
    if (key && name) out.set(key, name);
  }
  return out;
}

// Neighbourhoods, historical, abandoned and destroyed places aren't cities people live in today.
const SKIP_FEATURES = new Set(["PPLX", "PPLH", "PPLQ", "PPLW", "PPLCH"]);

/**
 * GeoNames "geoname" TSV: id, name, asciiname, alternatenames, lat, lng, feature class,
 * feature code, country, cc2, admin1, admin2, admin3, admin4, population, elevation, dem,
 * timezone, modified.
 */
export function parseGeoNamesCities(tsv: string, admin1Names: Map<string, string>, countries?: ReadonlySet<string>): CityRow[] {
  const rows: CityRow[] = [];
  for (const line of tsv.split("\n")) {
    const c = line.replace(/\r$/, "").split("\t");
    if (c.length < 18 || c[6] !== "P" || SKIP_FEATURES.has(c[7] ?? "")) continue;
    const [id, name, ascii, alt, lat, lng, , , countryCode, , admin1] = c;
    const timezone = c[17];
    if (!id || !name || !lat || !lng || !countryCode || !timezone) continue;
    if (countries && !countries.has(countryCode)) continue;
    rows.push({
      id: Number(id),
      countryCode,
      name,
      asciiName: ascii || name,
      // Some capitals have thousands of alternate names; the first few kB cover every common spelling.
      altNames: alt ? alt.slice(0, 4000) : null,
      admin1Code: admin1 || null,
      admin1Name: admin1 ? (admin1Names.get(`${countryCode}.${admin1}`) ?? null) : null,
      latitude: lat,
      longitude: lng,
      population: Number(c[14]) || 0,
      timezone,
    });
  }
  return rows;
}

/** One multi-row INSERT … ON CONFLICT per chunk (thousands of single upserts time out on a remote DB). */
export async function loadCities(prisma: PrismaClient, rows: CityRow[], log = true) {
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const values = Prisma.join(
      rows
        .slice(i, i + CHUNK)
        .map(
          (r) =>
            Prisma.sql`(${r.id}, ${r.countryCode}, ${r.name}, ${r.asciiName}, ${r.altNames}, ${r.admin1Code}, ${r.admin1Name}, ${r.latitude}::numeric, ${r.longitude}::numeric, ${r.population}, ${r.timezone})`,
        ),
    );
    await prisma.$executeRaw`
      INSERT INTO "City" ("id", "countryCode", "name", "asciiName", "altNames", "admin1Code", "admin1Name", "latitude", "longitude", "population", "timezone")
      VALUES ${values}
      ON CONFLICT ("id") DO UPDATE SET
        "countryCode" = EXCLUDED."countryCode", "name" = EXCLUDED."name", "asciiName" = EXCLUDED."asciiName",
        "altNames" = EXCLUDED."altNames", "admin1Code" = EXCLUDED."admin1Code", "admin1Name" = EXCLUDED."admin1Name",
        "latitude" = EXCLUDED."latitude", "longitude" = EXCLUDED."longitude", "population" = EXCLUDED."population",
        "timezone" = EXCLUDED."timezone"`;
    if (log) process.stdout.write(`\r  ${Math.min(i + CHUNK, rows.length)}/${rows.length}`);
  }
  if (log) process.stdout.write("\n");
}

/** The City table replaces the synthetic "~<geonameid>" place rows older imports stored as postal codes. */
async function removeLegacyPlaceRows(prisma: PrismaClient, countries: string[] | null) {
  const n = countries
    ? await prisma.$executeRaw`DELETE FROM "PostalCode" WHERE "postalCode" LIKE '~%' AND "countryCode" = ANY(${countries})`
    : await prisma.$executeRaw`DELETE FROM "PostalCode" WHERE "postalCode" LIKE '~%'`;
  if (n) console.info(`  removed ${n} legacy place rows from PostalCode`);
}

export function fixtureRows(): CityRow[] {
  return CITY_FIXTURE.map(([id, countryCode, name, asciiName, admin1Code, admin1Name, lat, lng, population, timezone]) => ({
    id,
    countryCode,
    name,
    asciiName,
    altNames: null,
    admin1Code,
    admin1Name,
    latitude: String(lat),
    longitude: String(lng),
    population,
    timezone,
  }));
}

async function bytesFrom(pathOrUrl: string): Promise<Uint8Array> {
  if (!/^https?:\/\//.test(pathOrUrl)) return new Uint8Array(await readFile(pathOrUrl));
  const res = await fetch(pathOrUrl);
  if (!res.ok) throw new Error(`Download failed for ${pathOrUrl}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function main() {
  // Loaded here, not at import time: tests import the parsers and must not pick up .env.
  loadEnv({ quiet: true });
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const prisma = client();
  try {
    if (args.includes("--fixture")) {
      console.info("Loading the city fixture…");
      await loadCities(prisma, fixtureRows());
      await removeLegacyPlaceRows(prisma, [...new Set(CITY_FIXTURE.map((c) => c[1]))]);
      return;
    }
    const all = args.some((a) => a.toUpperCase() === "ALL");
    const optionValues = new Set(["--source", "--file", "--admin1"].map(opt));
    const countries = args.filter((a) => /^[A-Za-z]{2}$/.test(a) && !optionValues.has(a)).map((a) => a.toUpperCase());
    if (!all && countries.length === 0) throw new Error("Usage: pnpm geo:import-cities AE PK US … | ALL | --fixture  [--source 5000|15000] [--file cities.zip] [--admin1 admin1CodesASCII.txt]");
    const source = opt("--source") ?? "5000";
    if (!["500", "1000", "5000", "15000"].includes(source)) throw new Error("--source must be 500, 1000, 5000 or 15000");

    console.info(`Reading GeoNames cities${source}…`);
    const admin1 = parseAdmin1(strFromU8(await bytesFrom(opt("--admin1") ?? "https://download.geonames.org/export/dump/admin1CodesASCII.txt")));
    const files = unzipSync(await bytesFrom(opt("--file") ?? `https://download.geonames.org/export/dump/cities${source}.zip`));
    const txt = Object.keys(files).find((n) => n.endsWith(".txt"));
    if (!txt) throw new Error("No data file in the archive");
    const rows = parseGeoNamesCities(strFromU8(files[txt]!), admin1, all ? undefined : new Set(countries));
    console.info(`Importing ${rows.length} cities (${all ? "all countries" : countries.join(", ")})…`);
    await loadCities(prisma, rows);
    await removeLegacyPlaceRows(prisma, all ? null : countries);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.endsWith("import-cities.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
