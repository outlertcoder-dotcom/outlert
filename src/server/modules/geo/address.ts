import "server-only";
import { AppError } from "@/lib/errors";
import { distanceMiles, usesPostalCode, type LatLng } from "@/lib/geo";
import { addressFieldsFromCity, countryHasCities, requireCityIn } from "./cities";
import { geocodeAddress, MAX_PIN_DISTANCE_MI, resolveCoordinates } from "./service";

export type AddressInput = {
  countryCode: string;
  cityId: number | null;
  /** Typed name: only accepted for countries without a city list. */
  city: string;
  region: string;
  postalCode: string;
  pin?: LatLng | null;
};

/**
 * Turns form input into the stored address fields. A chosen city supplies the canonical
 * name, region and centre (so "karachi" is stored as "Karachi"). Coordinates come from the
 * map pin, else the city centre, else the postal code (resolveCoordinates). Typed cities are
 * accepted only where we have no city list for the country, and are geocoded by name.
 */
export async function addressFromInput(input: AddressInput, fields: { city?: string; pin?: string } = {}) {
  const cityField = fields.city ?? "cityId";
  const pinField = fields.pin ?? "latitude";
  const countryCode = input.countryCode.toUpperCase();
  let city: string;
  let region: string | null;
  let cityId: number | null = null;
  let centre: LatLng | null = null;

  if (input.cityId !== null) {
    const f = addressFieldsFromCity(await requireCityIn(countryCode, input.cityId, cityField));
    ({ city, region, cityId } = f);
    centre = { lat: f.lat, lng: f.lng };
  } else {
    if (await countryHasCities(countryCode)) throw new AppError("VALIDATION", "Choose your city from the list", { fieldErrors: { [cityField]: ["Choose your city from the list"] } });
    city = input.city.trim();
    if (city.length < 2) throw new AppError("VALIDATION", "Enter your city", { fieldErrors: { [cityField]: ["Enter your city"] } });
    region = input.region.trim() || null;
  }

  if (input.pin && centre && distanceMiles(input.pin, centre) > MAX_PIN_DISTANCE_MI) {
    const message = `The pin is more than 100 km from ${city}. Move it closer, or choose the right city.`;
    throw new AppError("VALIDATION", message, { fieldErrors: { [pinField]: [message] } });
  }

  const postalCode = usesPostalCode(countryCode) && input.postalCode.trim() ? input.postalCode.trim().toUpperCase() : null;
  let { coords, source } = await resolveCoordinates({ pin: input.pin ?? null, city: centre, postalCode, countryCode });
  if (!coords && cityId === null) {
    coords = await geocodeAddress({ postalCode: null, city, region, countryCode });
    if (coords) source = "city";
  }
  return {
    data: { cityId, city, region, postalCode, countryCode, latitude: coords?.lat ?? null, longitude: coords?.lng ?? null },
    source,
  };
}
