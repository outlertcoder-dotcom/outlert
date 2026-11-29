import { describe, expect, it } from "vitest";
import { filterOptions } from "@/components/ui/combobox";
import { countryName, foldForSearch, formatPlace, postalCodeLabel, regionForAddress, regionLabel, tidyPlaceName, usStateCode, usesPostalCode } from "@/lib/geo";

describe("formatPlace", () => {
  it("uses the state code in the US and the country elsewhere", () => {
    expect(formatPlace({ city: "Austin", region: "TX", countryCode: "US" })).toBe("Austin, TX");
    expect(formatPlace({ city: "Austin", region: "Texas", countryCode: "US" })).toBe("Austin, TX");
    // The IP region code "AZ" (Abu Dhabi emirate) must never read as Arizona.
    expect(formatPlace({ city: "Abu Dhabi", region: "AZ", countryCode: "AE" })).toBe("Abu Dhabi, UAE");
    expect(formatPlace({ city: "Karachi", region: "Sindh", countryCode: "PK" })).toBe("Karachi, Pakistan");
    expect(formatPlace({ city: "London", region: "England", countryCode: "GB" })).toBe("London, UK");
  });
  it("tidies old lower-case names and copes with missing parts", () => {
    expect(formatPlace({ city: "karachi", region: null, countryCode: "PK" })).toBe("Karachi, Pakistan");
    expect(tidyPlaceName("ras al khaimah")).toBe("Ras Al Khaimah");
    expect(tidyPlaceName("McAllen")).toBe("McAllen");
    expect(formatPlace({ city: "Austin", region: null, countryCode: "US" })).toBe("Austin");
    expect(formatPlace({ city: "", region: null, countryCode: "AE" })).toBe("UAE");
  });
});

describe("country helpers", () => {
  it("names countries, short and long", () => {
    expect(countryName("AE")).toBe("United Arab Emirates");
    expect(countryName("ae", { short: true })).toBe("UAE");
    expect(countryName("PK", { short: true })).toBe("Pakistan");
  });
  it("knows where postal codes are used and what regions are called", () => {
    expect(usesPostalCode("AE")).toBe(false);
    expect(usesPostalCode("PK")).toBe(true);
    expect(postalCodeLabel("US")).toBe("ZIP code");
    expect(postalCodeLabel("PK")).toBe("Postal code");
    expect(regionLabel("AE")).toBe("Emirate");
    expect(regionLabel("FR")).toBe("Region");
    expect(usStateCode("texas")).toBe("TX");
    expect(usStateCode("Sindh")).toBeNull();
    expect(regionForAddress({ countryCode: "US", admin1Code: "TX", admin1Name: "Texas" })).toBe("TX");
    expect(regionForAddress({ countryCode: "PK", admin1Code: "05", admin1Name: "Sindh" })).toBe("Sindh");
  });
});

describe("combobox filtering", () => {
  const opts = [
    { value: "AE", label: "United Arab Emirates", keywords: "AE UAE Emirates Dubai" },
    { value: "Asia/Dubai", label: "Dubaï", description: "GMT+04:00" },
    { value: "PK", label: "Pakistan", keywords: "PK" },
    { value: "SA", label: "Saudi Arabia", keywords: "SA KSA Saudi" },
  ];
  it("is accent- and case-insensitive and ranks label prefixes first", () => {
    expect(foldForSearch("São Paulo")).toBe("sao paulo");
    expect(filterOptions(opts, "dubai").map((o) => o.value)).toEqual(["Asia/Dubai", "AE"]);
    expect(filterOptions(opts, "ARAB").map((o) => o.value)).toEqual(["AE", "SA"]);
    expect(filterOptions(opts, "ksa").map((o) => o.value)).toEqual(["SA"]);
    expect(filterOptions(opts, "zz")).toEqual([]);
    expect(filterOptions(opts, "  ")).toHaveLength(4);
  });
});
