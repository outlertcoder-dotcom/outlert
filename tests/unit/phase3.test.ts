import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/lib/auth-errors";
import { maskIp, summarizeUserAgent } from "@/lib/user-agent";
import { deleteAccountSchema, profileSchema } from "@/lib/validation/account";
import { changePasswordSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";
import { createChannelSchema } from "@/lib/validation/channel";
import { isValidPostalCode, passwordStrength, personNameSchema } from "@/lib/validation/common";

describe("user agent summary", () => {
  it.each([
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
      "Safari on iPhone",
      "mobile",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      "Chrome on macOS",
      "desktop",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0",
      "Edge on Windows",
      "desktop",
    ],
    [
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      "Chrome on Android",
      "mobile",
    ],
    [null, "Unknown browser on Unknown OS", "desktop"],
  ])("%s", (ua, label, device) => {
    expect(summarizeUserAgent(ua)).toMatchObject({ label, device });
  });
  it("masks IPs", () => {
    expect(maskIp("203.0.113.42")).toBe("203.0.113.x");
    expect(maskIp("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:85a3:…");
    expect(maskIp(null)).toBeNull();
  });
});

describe("validation", () => {
  it("names reject links and markup", () => {
    expect(personNameSchema.safeParse("Ada Lovelace").success).toBe(true);
    expect(personNameSchema.safeParse("visit www.spam.com").success).toBe(false);
    expect(personNameSchema.safeParse("<script>").success).toBe(false);
  });
  it("sign-up requires accepted terms and a 10+ char password", () => {
    const base = { name: "Ada", email: "ADA@Example.com ", password: "long enough pass", acceptTerms: true };
    expect(signUpSchema.parse(base).email).toBe("ada@example.com");
    expect(signUpSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, password: " padded password " }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x", rememberMe: true }).success).toBe(true);
  });
  it("change password must differ and confirm must match", () => {
    const ok = {
      currentPassword: "old password 1",
      newPassword: "new password 22",
      confirm: "new password 22",
      signOutOthers: true,
    };
    expect(changePasswordSchema.safeParse(ok).success).toBe(true);
    expect(changePasswordSchema.safeParse({ ...ok, confirm: "nope" }).success).toBe(false);
    expect(
      changePasswordSchema.safeParse({ ...ok, newPassword: "old password 1", confirm: "old password 1" }).success,
    ).toBe(false);
  });
  it("postal codes are country-aware", () => {
    expect(isValidPostalCode("78701", "US")).toBe(true);
    expect(isValidPostalCode("78701-1234", "US")).toBe(true);
    expect(isValidPostalCode("7870", "US")).toBe(false);
    expect(isValidPostalCode("K1A 0B1", "CA")).toBe(true);
    expect(isValidPostalCode("SW1A 1AA", "GB")).toBe(true);
    expect(isValidPostalCode("75500", "PK")).toBe(true);
    expect(profileSchema.safeParse({ name: "Ada", countryCode: "US", postalCode: "ABC", timeZone: "" }).success).toBe(
      false,
    );
    expect(
      profileSchema.safeParse({ name: "Ada", countryCode: "US", postalCode: "", timeZone: "Mars/Base" }).success,
    ).toBe(false);
    expect(
      profileSchema.safeParse({ name: "Ada", countryCode: "us", postalCode: "", cityId: null, timeZone: "America/Chicago" }).success,
    ).toBe(true);
  });
  it("channel form normalizes and validates handles", () => {
    const base = {
      name: "Shop",
      handle: "@My_Shop",
      kind: "INDIVIDUAL",
      categoryId: "c1",
      countryCode: "US",
      cityId: 4671654,
      city: "",
      region: "",
      postalCode: "",
      acceptSellerTerms: true,
    };
    expect(createChannelSchema.parse(base).handle).toBe("my_shop");
    // A city from the list, or (countries without one) a typed name.
    expect(createChannelSchema.safeParse({ ...base, cityId: null }).success).toBe(false);
    expect(createChannelSchema.safeParse({ ...base, cityId: null, city: "Austin" }).success).toBe(true);
    expect(createChannelSchema.safeParse({ ...base, handle: "support" }).success).toBe(false);
    expect(createChannelSchema.safeParse({ ...base, acceptSellerTerms: false }).success).toBe(false);
  });
  it("delete schema lowercases the confirmation email", () => {
    expect(deleteAccountSchema.parse({ confirmEmail: " Me@Example.com " }).confirmEmail).toBe("me@example.com");
  });
  it("password strength meter", () => {
    expect(passwordStrength("").score).toBe(0);
    expect(passwordStrength("password123456").score).toBe(0);
    expect(passwordStrength("aaaaaaaaaaaa").score).toBe(0);
    expect(passwordStrength("Correct-Horse-Battery-9").label).toBe("Strong");
  });
});

describe("auth error messages never leak server text", () => {
  it("maps known codes and hides unknown ones", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toMatch(/don't match/);
    expect(authErrorMessage({ status: 429 })).toMatch(/Too many attempts/);
    expect(authErrorMessage({ code: "SOMETHING_INTERNAL", message: "Prisma P2002 at user.ts:42" })).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
