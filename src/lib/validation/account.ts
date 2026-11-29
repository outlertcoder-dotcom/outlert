import { z } from "zod";
import { cityIdSchema, countryCodeSchema, isValidPostalCode, personNameSchema, timeZoneSchema } from "./common";

export const profileSchema = z
  .object({
    name: personNameSchema,
    countryCode: countryCodeSchema,
    postalCode: z.string().trim().max(12),
    /** Home city (optional): powers "near you" and suggests the time zone. */
    cityId: cityIdSchema,
    /** "" means "use my device's time zone". */
    timeZone: z.union([z.literal(""), timeZoneSchema]),
  })
  .refine((v) => v.postalCode === "" || isValidPostalCode(v.postalCode, v.countryCode), {
    path: ["postalCode"],
    message: "Enter a valid postal code for the selected country",
  });
export type ProfileInput = z.infer<typeof profileSchema>;

export const MAX_INTERESTS = 20;
export const interestsSchema = z.object({
  categoryIds: z
    .array(z.string().min(1).max(40))
    .max(MAX_INTERESTS, `Pick up to ${MAX_INTERESTS} categories`)
    .transform((ids) => [...new Set(ids)]),
});

export const deleteAccountSchema = z.object({
  confirmEmail: z.string().trim().toLowerCase(),
  password: z.string().max(128).optional(),
});
