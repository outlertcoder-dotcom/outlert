import { beforeAll, describe, expect, it } from "vitest";
import { updateChannelLocation } from "@/server/modules/channels/manage";
import { nearbyDeals } from "@/server/modules/deals/queries";
import { addressFromInput } from "@/server/modules/geo/address";
import { matchCityByName, nearestCity, searchCities, topCities } from "@/server/modules/geo/cities";
import { fixtureRows, loadCities } from "../../scripts/import-cities";
import { actorFor, createCategory, createDeal, createUser, db, resetDatabase } from "./helpers";

const KARACHI = 1174872;
const ABU_DHABI = 292968;
const AUSTIN = 4671654;

beforeAll(async () => {
  await resetDatabase();
  await loadCities(db(), fixtureRows(), false);
});

describe("city search", () => {
  it("matches name prefixes first, biggest city first, ignoring case and accents", async () => {
    expect((await searchCities("AE", "abu"))[0]).toMatchObject({ id: ABU_DHABI, name: "Abu Dhabi", region: "Abu Dhabi", timezone: "Asia/Dubai" });
    expect((await searchCities("ae", "DUBAI"))[0]?.name).toBe("Dubai");
    // "Warīsān" is stored with diacritics; ASCII and accented queries both find it.
    expect((await searchCities("AE", "warisan")).map((c) => c.name)).toContain("Warīsān");
    expect((await searchCities("AE", "Warīsān")).map((c) => c.name)).toContain("Warīsān");
  });

  it("narrows by region and tolerates typos", async () => {
    const austin = await searchCities("US", "Austin, TX");
    expect(austin[0]).toMatchObject({ id: AUSTIN, regionCode: "TX", region: "Texas" });
    expect((await searchCities("PK", "karachy")).map((c) => c.id)).toContain(KARACHI);
  });

  it("stays inside the country and lists the largest cities for an empty query", async () => {
    expect((await searchCities("PK", "abu")).every((c) => c.countryCode === "PK")).toBe(true);
    expect((await topCities("PK", 2)).map((c) => c.name)).toEqual(["Lahore", "Karachi"]);
  });

  it("pre-selects an old typed city only when exactly one matches", async () => {
    expect((await matchCityByName("PK", "karachi"))?.id).toBe(KARACHI);
    expect(await matchCityByName("PK", "Nowhere-ville")).toBeNull();
  });

  it("reverse geocodes to the nearest city", async () => {
    expect((await nearestCity({ lat: 24.86, lng: 67.01 }))?.id).toBe(KARACHI);
    expect(await nearestCity({ lat: 0.5, lng: -30 })).toBeNull(); // mid-Atlantic
  });
});

describe("address coordinates precedence", () => {
  it("pin → city centre → postal code → nothing", async () => {
    const pin = { lat: 24.8701, lng: 67.0302 };
    const pinned = await addressFromInput({ countryCode: "PK", cityId: KARACHI, city: "", region: "", postalCode: "", pin });
    expect(pinned.source).toBe("pin");
    expect(pinned.data).toMatchObject({ cityId: KARACHI, city: "Karachi", region: "Sindh", latitude: pin.lat, longitude: pin.lng });

    const centre = await addressFromInput({ countryCode: "PK", cityId: KARACHI, city: "", region: "", postalCode: "75500" });
    expect(centre.source).toBe("city");
    expect(centre.data.latitude).toBeCloseTo(24.8608, 3);

    // Countries without a city list: typed city, located by postal code when we have it.
    await db().postalCode.upsert({ where: { countryCode_postalCode: { countryCode: "DE", postalCode: "10115" } }, create: { countryCode: "DE", postalCode: "10115", placeName: "Berlin", latitude: 52.532, longitude: 13.3849 }, update: {} });
    const postal = await addressFromInput({ countryCode: "DE", cityId: null, city: "Berlin", region: "", postalCode: "10115" });
    expect(postal).toMatchObject({ source: "postal", data: { cityId: null, city: "Berlin", postalCode: "10115" } });

    const none = await addressFromInput({ countryCode: "DE", cityId: null, city: "Kleinstadt", region: "", postalCode: "" });
    expect(none).toMatchObject({ source: null, data: { latitude: null, longitude: null } });
  });

  it("stores the canonical city name and ignores postal codes where countries don't use them", async () => {
    const r = await addressFromInput({ countryCode: "AE", cityId: ABU_DHABI, city: "abu dhabi", region: "", postalCode: "00000" });
    expect(r.data).toMatchObject({ city: "Abu Dhabi", region: "Abu Dhabi", postalCode: null, countryCode: "AE" });
    expect((await addressFromInput({ countryCode: "US", cityId: AUSTIN, city: "", region: "", postalCode: "78701" })).data.region).toBe("TX");
  });

  it("rejects pins far from the city, cities from another country, and typed cities where we have a list", async () => {
    await expect(addressFromInput({ countryCode: "PK", cityId: KARACHI, city: "", region: "", postalCode: "", pin: { lat: 31.55, lng: 74.35 } })).rejects.toMatchObject({ code: "VALIDATION", fieldErrors: { latitude: [expect.stringMatching(/more than 100 km from Karachi/)] } });
    await expect(addressFromInput({ countryCode: "AE", cityId: KARACHI, city: "", region: "", postalCode: "" })).rejects.toMatchObject({ code: "VALIDATION", fieldErrors: { cityId: ["Choose your city from the list"] } });
    await expect(addressFromInput({ countryCode: "PK", cityId: null, city: "karachi", region: "", postalCode: "" })).rejects.toMatchObject({ code: "VALIDATION", fieldErrors: { cityId: ["Choose your city from the list"] } });
  });
});

describe("a Karachi seller who pins the map", () => {
  it("shows up near a buyer who picks Karachi", async () => {
    const owner = await createUser();
    const address = await db().address.create({ data: { city: "karachi", countryCode: "PK" } });
    const channel = await db().channel.create({ data: { ownerId: owner.id, handle: "karachi_shop", name: "Karachi Shop", addressId: address.id } });
    const actor = await actorFor(owner.id);
    const saved = await updateChannelLocation(actor, channel.id, { line1: "", countryCode: "PK", cityId: KARACHI, city: "", region: "", postalCode: "", latitude: 24.8155, longitude: 67.0287, showAddress: false });
    expect(saved).toEqual({ geocoded: true, pinned: true });
    const stored = await db().address.findUniqueOrThrow({ where: { id: address.id } });
    expect(stored).toMatchObject({ city: "Karachi", region: "Sindh", cityId: KARACHI });

    const cat = await createCategory();
    const deal = await createDeal(channel.id, owner.id, cat.id, { redemptionMethod: "IN_STORE", externalUrl: null, status: "PUBLISHED", publishedAt: new Date() });
    const karachi = (await searchCities("PK", "Karachi"))[0]!;
    const { items } = await nearbyDeals({ lat: karachi.lat, lng: karachi.lng, city: karachi.name, region: karachi.region }, { limit: 12, min: 1 });
    expect(items.map((d) => d.id)).toContain(deal.id);
    expect(items.find((d) => d.id === deal.id)?.location).toMatchObject({ city: "Karachi", countryCode: "PK" });
  });
});
