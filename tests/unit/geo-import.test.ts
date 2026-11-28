import { describe, expect, it } from "vitest";
import { PICKER_COUNTRIES, pickerCountry } from "@/config/countries";
import { parseGeoNamesPlaces } from "../../scripts/import-postal-codes";

const row = (id: string, name: string, cls: string, code: string, admin1: string, population: number) =>
  [id, name, name, "", "24.68", "46.72", cls, code, "SA", "", admin1, "", "", "", String(population)].join("\t");

describe("parseGeoNamesPlaces", () => {
  const admin1 = new Map([["SA.10", "Riyadh Region"]]);

  it("keeps towns ≥ 1000 people and all capitals, with region names and a synthetic key", () => {
    const tsv = [
      row("108410", "Riyadh", "P", "PPLC", "10", 4_205_961),
      row("1", "Tiny Village", "P", "PPL", "10", 120),
      row("2", "Small Seat", "P", "PPLA2", "10", 0),
      row("3", "A Mountain", "T", "MT", "10", 5000),
    ].join("\n");
    const rows = parseGeoNamesPlaces(tsv, admin1);
    expect(rows.map((r) => r.placeName)).toEqual(["Riyadh", "Small Seat"]);
    expect(rows[0]).toMatchObject({
      countryCode: "SA",
      postalCode: "~108410",
      adminCode1: null,
      adminName1: "Riyadh Region",
    });
  });
});

describe("pickerCountry", () => {
  it("returns the matching country or the default", () => {
    expect(pickerCountry("pk").code).toBe("PK");
    expect(pickerCountry("FR").code).toBe(PICKER_COUNTRIES[0].code);
    expect(pickerCountry(null).code).toBe("US");
  });
});
