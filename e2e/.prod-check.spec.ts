import { expect, test, type Page } from "@playwright/test";
import { pickOption, signIn } from "./helpers";

// Live-site smoke check (not part of the suite: the name starts with a dot). Retests the testing_V1 client items
// on a deployed site; saves no deals or settings (the upload step leaves one unattached image, pruned later).
// Run: E2E_INCLUDE_DOTFILES=1 E2E_BASE_URL=https://outlert.vercel.app pnpm exec playwright test e2e/.prod-check.spec.ts --project=desktop
// The seller steps need the demo seller to have a password on that site (pnpm db:seed:demo creates it).
const DEMO_PASSWORD = "Outlert-demo-mod-2026";
test.skip(({ isMobile }) => isMobile, "desktop");
test.describe.configure({ mode: "serial", timeout: 120_000 });

async function signInAs(page: Page, email: string) {
  await expect(async () => {
    await signIn(page, email, DEMO_PASSWORD);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10_000 });
  }).toPass({ timeout: 60_000 });
}

test("APIs: health, cities, places labels", async ({ request }) => {
  const health = await (await request.get("/api/health")).json();
  console.info("health", JSON.stringify(health.checks));
  expect(health.status).toBe("ok");
  const cities = await (await request.get("/api/geo/cities?country=AE&q=abu")).json();
  expect(cities.cities[0]).toMatchObject({ name: "Abu Dhabi", region: "Abu Dhabi", timezone: "Asia/Dubai" });
  const pk = await (await request.get("/api/geo/cities?country=PK&q=karachi")).json();
  expect(pk.cities[0]).toMatchObject({ name: "Karachi", region: "Sindh" });
  const places = await (await request.get("/api/geo/places?country=AE&q=abu")).json();
  expect(places.places[0].label).toBe("Abu Dhabi, UAE");
  const dubaiAccent = await (await request.get("/api/geo/cities?country=AE&q=dub")).json();
  expect(dubaiAccent.cities[0].name).toBe("Dubai");
});

test("issue 5: Terms link on sign-up opens one tab and leaves the checkbox alone", async ({ page, context }) => {
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  const before = context.pages().length;
  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: /^Terms/ }).click({ modifiers: ["ControlOrMeta"] })]);
  await tab.waitForLoadState();
  await page.waitForTimeout(800);
  expect(context.pages().length).toBe(before + 1);
  await expect(page.getByRole("checkbox", { name: /I agree/ })).not.toBeChecked();
  await tab.goto("/terms#seller-rules");
  await expect(tab.locator("#seller-rules")).toBeVisible();
});

test("issues 2, 3, 4, 7, 9, 10, 11, 12 as the demo seller (nothing saved)", async ({ page }) => {
  await signInAs(page, "austin.bikeworks@demo.outlert.test");

  // Issue 2: time zone picker with friendly labels.
  await page.goto("/dashboard/settings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Time zone\b/ }).click();
  await page.getByRole("combobox", { name: /Search time zone/ }).fill("UAE");
  await expect(page.getByRole("option", { name: /\(GMT\+04:00\) Dubai/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Issues 4, 7, 12: country → city → region, postal code hidden for the UAE, map pin.
  await page.goto("/business/channel-settings#location");
  await page.waitForLoadState("networkidle");
  const location = page.getByRole("region", { name: "Location" });
  await pickOption(page, "Country", "uae", /^United Arab Emirates/);
  await expect(location.getByLabel(/Postal code|ZIP code/)).toHaveCount(0);
  await pickOption(page, "City", "abu", /^Abu Dhabi/);
  await expect(location.getByLabel("Emirate", { exact: true })).toHaveValue("Abu Dhabi");
  await expect(page.getByRole("button", { name: /Map pin for Abu Dhabi/ })).toBeVisible({ timeout: 20_000 });
  await expect(location.getByText(/approximate location \(about 1 km\)/)).toBeVisible();

  // Issues 9, 11 (and the currency default): deal editor.
  await page.goto("/business/deals/new");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Currency USD/ })).toBeVisible();
  await page.getByLabel("Original price").fill("3799");
  await page.getByLabel("Deal price").fill("3600");
  await expect(page.getByRole("alert").filter({ hasText: "deals need at least 10% off to be published" })).toContainText("Set the deal price to $3,419.10 or lower");
  await expect(page.getByRole("button", { name: /Submit for review|Publish deal/ })).toBeDisabled();
  await page.getByRole("button", { name: /^Ends\b/ }).click();
  await expect(page.getByRole("button", { name: "End of month" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Issues 6, 10: uploads report the real reason.
  await page.getByRole("button", { name: "Add photos" }).click();
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#3a7" } }).jpeg().toBuffer();
  await page.locator('input[type="file"][multiple]').setInputFiles([{ name: "check.jpg", mimeType: "image/jpeg", buffer: jpg }]);
  const toast = page.locator("[data-sonner-toast]").first();
  const uploaded = page.getByRole("list", { name: "Deal photos" }).getByRole("img");
  await expect(toast.or(uploaded.first())).toBeVisible({ timeout: 45_000 });
  console.info("upload result:", (await uploaded.count()) > 0 ? "uploaded" : await toast.textContent());
});

test("issue 8 and labels: channel page, location chip", async ({ page }) => {
  await page.goto("/channels/austin_bikeworks");
  await expect(page.getByText("Austin, TX").first()).toBeVisible();
  const chip = page.getByRole("button", { name: /^Location:/ }).first();
  console.info("location chip:", await chip.getAttribute("aria-label"));
});

test("issue 9: owner sees the minimum discount setting", async ({ page }) => {
  await signInAs(page, "owner@demo.outlert.test");
  await page.goto("/admin/settings");
  await expect(page.getByText("Minimum discount to publish")).toBeVisible();
});
