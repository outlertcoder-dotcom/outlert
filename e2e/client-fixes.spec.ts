import { expect, test } from "@playwright/test";
import { createChannelViaUi, pickOption, signUpAndVerify, uniqueEmail } from "./helpers";

/**
 * Client testing round (testing_V1): new-tab links, map pinning, minimum discount, the channel
 * description clamp and the welcome notification. Desktop only: they need mouse modifiers,
 * keyboard on a map marker or a wide layout.
 */
test.describe("client fixes", () => {
  test.skip(({ isMobile }) => isMobile, "desktop interactions");

  test("links that open a new tab open exactly one and never toggle the checkbox", async ({ page, context }) => {
    await page.goto("/signup");
    await page.waitForLoadState("networkidle");
    const checkbox = page.getByRole("checkbox", { name: /I agree/ });
    for (const how of [{ modifiers: ["ControlOrMeta" as const] }, { button: "middle" as const }]) {
      const before = context.pages().length;
      const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: /^Terms/ }).click(how)]);
      await tab.waitForLoadState();
      await page.waitForTimeout(600); // a second tab would open within this window
      expect(context.pages().length).toBe(before + 1);
      await expect(checkbox).not.toBeChecked();
      await tab.close();
    }
  });

  test("seller rules link opens the rules once; welcome notification points at channels", async ({ page, context }) => {
    test.setTimeout(120_000);
    await signUpAndVerify(page, { email: uniqueEmail("rules") });
    await page.getByRole("button", { name: /Notifications, 1 unread/ }).click();
    await expect(page.getByRole("menuitem", { name: /Welcome to Outlert/ })).toHaveAttribute("href", "/channels");
    await page.keyboard.press("Escape");

    await page.goto("/business/upgrade");
    await page.waitForLoadState("networkidle");
    const box = page.getByRole("checkbox", { name: /honor my deals/ });
    const before = context.pages().length;
    const [tab] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: /Read the seller rules/ }).click({ modifiers: ["ControlOrMeta"] })]);
    await tab.waitForLoadState();
    expect(tab.url()).toContain("/terms#seller-rules");
    await expect(tab.locator("#seller-rules")).toBeVisible();
    await page.waitForTimeout(600);
    expect(context.pages().length).toBe(before + 1);
    await expect(box).not.toBeChecked();
  });

  test("a Karachi seller picks the city, pins the map with the keyboard and saves", async ({ page }) => {
    test.setTimeout(180_000);
    const handle = `e2e_khi_${Date.now().toString(36)}`;
    await createChannelViaUi(page, { handle, name: "E2E Karachi Mobiles", email: uniqueEmail("karachi") });
    await page.goto("/business/channel-settings#location");
    await page.waitForLoadState("networkidle");
    const location = page.getByRole("region", { name: "Location" });
    await pickOption(page, "Country", "pakistan", /^Pakistan/);
    // Pakistan uses postal codes, the UAE doesn't; the region comes from the city.
    await expect(location.getByLabel("Postal code (optional)")).toBeVisible();
    await pickOption(page, "City", "karachi", /^Karachi/);
    await expect(location.getByLabel("Province", { exact: true })).toHaveValue("Sindh");

    const pin = page.getByRole("button", { name: /Map pin for Karachi/ });
    await expect(pin).toBeVisible({ timeout: 20_000 });
    await expect(location.getByText(/\(city centre\)/)).toBeVisible();
    await pin.focus();
    for (const key of ["ArrowUp", "ArrowUp", "ArrowRight"]) await page.keyboard.press(key);
    await expect(location.getByText(/\(city centre\)/)).toHaveCount(0);
    const coords = (await location.getByText(/^Pin at /).textContent())!.match(/Pin at (-?\d+\.\d+), (-?\d+\.\d+)/)!;
    await location.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Location saved with your map pin")).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("region", { name: "Location" }).getByText(`Pin at ${coords[1]}, ${coords[2]}.`, { exact: false })).toBeVisible();
    await page.goto(`/channels/${handle}`);
    await expect(page.getByText("Karachi, Pakistan").first()).toBeVisible();
  });

  test("minimum discount: live message, suggested price, publish disabled; long descriptions clamp with …more", async ({ page }) => {
    test.setTimeout(180_000);
    const handle = `e2e_min_${Date.now().toString(36)}`;
    await createChannelViaUi(page, { handle, name: "E2E Min Discount", email: uniqueEmail("mindisc") });

    await page.goto("/business/deals/new");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Original price").fill("3799");
    await page.getByLabel("Deal price").fill("3600");
    const alert = page.getByRole("alert").filter({ hasText: "deals need at least 10% off to be published" });
    await expect(alert).toContainText("Buyers will see 5.2% off");
    await expect(alert).toContainText("Set the deal price to $3,419.10 or lower");
    await expect(page.getByRole("button", { name: /Submit for review|Publish deal/ })).toBeDisabled();
    await page.getByLabel("Deal price").fill("3419.10");
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Submit for review|Publish deal/ })).toBeEnabled();

    // The end date picker opens from anywhere in the field and offers quick picks.
    await page.getByRole("button", { name: /^Ends\b/ }).click();
    await expect(page.getByRole("button", { name: "End of month" })).toBeVisible();
    await page.getByRole("button", { name: "End of today" }).click();
    await expect(page.getByRole("button", { name: /^Ends\b/ })).toContainText(/11:59/);

    // Description: line breaks and links kept; the header shows two lines and "…more".
    await page.goto("/business/channel-settings");
    await page.waitForLoadState("networkidle");
    const text = ["Phone repairs while you wait.", "Screens, batteries and charging ports.", "Open daily 10am–9pm.", "Book at https://example.com/book or email hi@example.com.", "Trade-ins welcome."].join("\n");
    await page.getByLabel("About your channel").fill(text);
    await page.getByRole("region", { name: "Profile" }).getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Channel profile saved")).toBeVisible();
    await page.goto(`/channels/${handle}`);
    const more = page.getByRole("link", { name: /…more/ });
    await expect(more).toBeVisible();
    await more.click();
    await expect(page).toHaveURL(/tab=about/);
    const about = page.getByRole("region", { name: "About" }).or(page.locator("section[aria-labelledby='about-h']"));
    await expect(about.getByRole("link", { name: "https://example.com/book" })).toHaveAttribute("rel", /nofollow/);
    await expect(about.getByText("Trade-ins welcome.")).toBeVisible();
  });
});
