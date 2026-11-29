import { describe, expect, it } from "vitest";
import { countryOptions } from "@/config/countries";
import { fixtureRows, parseAdmin1, parseGeoNamesCities } from "../../scripts/import-cities";

// geoname TSV: id, name, ascii, alt, lat, lng, class, code, cc, cc2, admin1, admin2, admin3, admin4, population, elevation, dem, timezone, modified
const row = (id: string, name: string, ascii: string, cls: string, code: string, cc: string, admin1: string, population: number, tz: string, alt = "") =>
  [id, name, ascii, alt, "24.45118", "54.39696", cls, code, cc, "", admin1, "", "", "", String(population), "", "5", tz, "2024-01-01"].join("\t");

describe("parseGeoNamesCities", () => {
  const admin1 = parseAdmin1("AE.01\tAbu Dhabi\tAbu Dhabi\t292969\nUS.TX\tTexas\tTexas\t4736286\n");

  it("keeps populated places with region names, ASCII names and time zones", () => {
    const tsv = [
      row("292968", "Abu Dhabi", "Abu Dhabi", "P", "PPLC", "AE", "01", 1_807_000, "Asia/Dubai", "Abou Dabi,Abu Zabi,أبو ظبي"),
      row("1", "Dubaï Marina", "Dubai Marina", "P", "PPLX", "AE", "03", 50_000, "Asia/Dubai"),
      row("2", "Old Fort", "Old Fort", "P", "PPLH", "AE", "01", 0, "Asia/Dubai"),
      row("3", "A Mountain", "A Mountain", "T", "MT", "AE", "01", 0, "Asia/Dubai"),
      row("4671654", "Austin", "Austin", "P", "PPLA", "US", "TX", 974_447, "America/Chicago"),
    ].join("\r\n");
    const rows = parseGeoNamesCities(tsv, admin1);
    expect(rows.map((r) => r.name)).toEqual(["Abu Dhabi", "Austin"]);
    expect(rows[0]).toMatchObject({ id: 292968, countryCode: "AE", admin1Code: "01", admin1Name: "Abu Dhabi", timezone: "Asia/Dubai", population: 1_807_000 });
    expect(rows[0]!.altNames).toContain("Abu Zabi");
    expect(rows[1]).toMatchObject({ admin1Code: "TX", admin1Name: "Texas" });
  });

  it("filters by country", () => {
    const tsv = [row("4671654", "Austin", "Austin", "P", "PPLA", "US", "TX", 1, "America/Chicago"), row("292968", "Abu Dhabi", "Abu Dhabi", "P", "PPLC", "AE", "01", 1, "Asia/Dubai")].join("\n");
    expect(parseGeoNamesCities(tsv, admin1, new Set(["AE"])).map((r) => r.countryCode)).toEqual(["AE"]);
  });

  it("ships a fixture covering the launch countries and the demo cities", () => {
    const rows = fixtureRows();
    for (const cc of ["AE", "PK", "US", "GB", "IN", "SA"]) expect(rows.filter((r) => r.countryCode === cc).length).toBeGreaterThanOrEqual(20);
    for (const name of ["Abu Dhabi", "Dubai", "Karachi", "Lahore", "Riyadh", "Austin", "Round Rock"]) expect(rows.some((r) => r.name === name)).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });
});

describe("countryOptions", () => {
  it("lists every country with search keywords", () => {
    const list = countryOptions();
    expect(list.find((c) => c.value === "AE")).toMatchObject({ label: "United Arab Emirates" });
    expect(list.find((c) => c.value === "AE")!.keywords).toContain("UAE");
    expect(list.length).toBeGreaterThan(200);
  });
});
