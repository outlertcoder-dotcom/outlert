import { test } from "@playwright/test";
import { createChannelViaUi, pickOption, uniqueEmail } from "./helpers";

// Manual review only (not part of the suite: the file name starts with a dot and is git-ignored by the run).
// 390 px wide, dark mode: channel setup, settings (map), deal editor, profile time zone, channel description.
test.use({ viewport: { width: 390, height: 844 }, colorScheme: "dark", deviceScaleFactor: 2, isMobile: true, hasTouch: true });

const out = process.env.SHOT_DIR ?? "test-results/manual";

test("manual screens", async ({ page }) => {
  test.setTimeout(240_000);
  const handle = `e2e_shots_${Date.now().toString(36)}`;
  await createChannelViaUi(page, { handle, name: "Shots Phone Shop", email: uniqueEmail("shots") });

  await page.goto("/business/channel-settings#location");
  await page.waitForLoadState("networkidle");
  await pickOption(page, "Country", "united arab", /^United Arab Emirates/);
  await pickOption(page, "City", "abu", /^Abu Dhabi/);
  await page.getByRole("button", { name: /Map pin for Abu Dhabi/ }).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.locator("#location-map").screenshot({ path: `${out}/settings-map.png` });
  await page.getByRole("region", { name: "Location" }).screenshot({ path: `${out}/settings-location.png` });

  await page.goto("/business/deals/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Original price").fill("3799");
  await page.getByLabel("Deal price").fill("3600");
  await page.locator("#offer").screenshot({ path: `${out}/deal-min-discount.png` });
  await page.getByRole("radio", { name: /In store/ }).check({ force: true }).catch(() => undefined);
  await page.getByText("A different address for this deal").click().catch(() => undefined);
  await page.locator("#how").screenshot({ path: `${out}/deal-address.png` });
  await page.getByRole("button", { name: /^Ends\b/ }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/deal-date-sheet.png` });
  await page.keyboard.press("Escape");

  await page.goto("/dashboard/settings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Time zone\b/ }).click();
  await page.getByRole("combobox", { name: /Search time zone/ }).fill("dubai");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/profile-timezone.png` });
  await page.keyboard.press("Escape");

  await page.goto("/business/channel-settings");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("About your channel").fill("Phone repairs while you wait 📱\nScreens, batteries and charging ports.\nOpen daily 10am–9pm. Book at https://example.com/book\nTrade-ins welcome.");
  await page.getByRole("region", { name: "Profile" }).getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Channel profile saved").waitFor();
  await page.goto(`/channels/${handle}`);
  await page.waitForLoadState("networkidle");
  await page.locator("header").filter({ hasText: "Shots Phone Shop" }).first().screenshot({ path: `${out}/channel-header.png` });

  await page.goto("/business/upgrade");
  await page.context().clearCookies();
});

test("channel setup form", async ({ page }) => {
  test.setTimeout(120_000);
  const { signUpAndVerify } = await import("./helpers");
  await signUpAndVerify(page, { email: uniqueEmail("setup") });
  await page.goto("/business/upgrade");
  await page.waitForLoadState("networkidle");
  await pickOption(page, "Country", "pakistan", /^Pakistan/);
  await pickOption(page, "City", "lah", /^Lahore/);
  await page.locator("form").first().screenshot({ path: `${out}/channel-setup.png` });
});
