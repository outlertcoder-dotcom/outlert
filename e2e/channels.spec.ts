import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";
import { createChannelViaUi, signUpAndVerify, uniqueEmail } from "./helpers";

/** Phase 5: channels. Requires demo data (pnpm geo:import --fixture && pnpm db:seed:demo). */
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS_DIR;

async function setAustin(context: BrowserContext) {
  const value = { v: 1, city: "Austin", region: "TX", cc: "US", lat: 30.27, lng: -97.74 };
  await context.addCookies([{ name: "outlert_loc", value: encodeURIComponent(JSON.stringify(value)), url: BASE }]);
}

async function png(width: number, height: number, hue = 210) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="hsl(${hue} 70% 45%)"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}" fill="#fff" opacity=".5"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function shot(page: Page, name: string, fullPage = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

test.describe("Phase 5 channels — public", () => {
  test("directory sorts nearest first, filters, and links to channels", async ({ page, context }) => {
    await setAustin(context);
    await page.goto("/channels");
    await expect(page.getByRole("heading", { level: 1, name: "Channels" })).toBeVisible();
    await expect(page.getByText(/channels? within 100 mi of Austin/)).toBeVisible();
    const first = page.getByRole("article").first();
    await expect(first).toContainText("Austin");
    await expect(page.getByRole("article").filter({ hasText: "Brooklyn Bagel" })).toHaveCount(0);
    await shot(page, "p5-channels");

    await page.getByLabel("Sort channels").selectOption("popular");
    await expect(page).toHaveURL(/sort=popular/);
    await expect(page.getByRole("article").filter({ hasText: "Brooklyn Bagel" })).toBeVisible();

    await page.getByRole("searchbox", { name: "Search channels" }).fill("tacos");
    await page.getByRole("searchbox", { name: "Search channels" }).press("Enter");
    await expect(page).toHaveURL(/q=tacos/);
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.getByRole("link", { name: "East Side Tacos" }).click();
    await expect(page).toHaveURL(/\/channels\/east_side_tacos$/);
  });

  test("channel page: header, deals, about tab, ended tab, case-insensitive URL", async ({ page, context }) => {
    await setAustin(context);
    await page.goto("/channels/AUSTIN_BIKEWORKS");
    await expect(page).toHaveURL(/\/channels\/austin_bikeworks$/);
    await expect(page.getByRole("heading", { level: 1, name: "Austin Bikeworks" })).toBeVisible();
    await expect(page.getByLabel("Verified business").first()).toBeVisible();
    await expect(page.getByText(/followers?$/).first()).toBeVisible();
    await expect(page.getByRole("article").first()).toBeVisible();
    await expect(page.getByText(/mi away/)).toBeVisible();
    await shot(page, "p5-channel");

    await page.getByRole("link", { name: "About", exact: true }).click();
    await expect(page).toHaveURL(/tab=about/);
    await expect(page.getByRole("complementary", { name: "Business information" })).toContainText("Business");
    await expect(page.getByText("1500 S Congress Ave")).toBeVisible(); // shop chose to show its address
    await page.getByRole("button", { name: "Show contact details" }).click();
    await expect(page.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:+15125550111");

    await page.getByRole("link", { name: "Ended", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No ended deals" })).toBeVisible();

    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
    expect(ld).toMatchObject({ "@type": "LocalBusiness", name: "Austin Bikeworks" });
  });

  test("private seller: city only, no street address anywhere", async ({ page }) => {
    await page.goto("/channels/maria_home_cleaning?tab=about");
    await expect(page.getByRole("heading", { level: 1, name: "Maria's Home Cleaning" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Business information" })).toContainText("Round Rock");
    await expect(page.getByRole("link", { name: "Open in Maps" })).toHaveCount(0);
  });

  test("deal page seller card links to the channel", async ({ page }) => {
    await page.goto("/search?q=tune-up&scope=everywhere");
    await page.getByRole("article").filter({ hasText: "Full tune-up" }).getByRole("link").first().click();
    await page.waitForURL(/\/deals\//);
    await page.getByRole("region", { name: "Seller" }).getByRole("link", { name: "Austin Bikeworks" }).click();
    await expect(page).toHaveURL(/\/channels\/austin_bikeworks$/);
  });

  test("visitors are asked to sign in to follow", async ({ page }) => {
    await page.goto("/channels/east_side_tacos");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Follow" }).first().click();
    await expect(page.getByText("Sign in to get notified when they post new deals.")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?next=%2Fchannels%2Feast_side_tacos",
    );
  });

  test("channel pages are accessible", async ({ page, context }) => {
    await setAustin(context);
    for (const path of ["/channels", "/channels/austin_bikeworks", "/channels/austin_bikeworks?tab=about"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(
        r.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${path}: ${v.id} ${v.nodes[0]?.target}`),
      ).toEqual([]);
    }
  });
});

test.describe("Phase 5 channels — members and owners", () => {
  test.skip(({ isMobile }) => isMobile, "desktop flows; mobile layout covered by the public tests");

  test("member follows and unfollows; Following page and home rail update", async ({ page, context }) => {
    test.slow();
    await signUpAndVerify(page, { email: uniqueEmail("follower") });
    await setAustin(context);
    await page.goto("/channels/east_side_tacos");
    await page.waitForLoadState("networkidle");
    const count = async () =>
      Number(
        (
          await page
            .getByText(/followers?$/)
            .first()
            .innerText()
        ).replace(/\D/g, ""),
      );
    const before = await count();
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(page.getByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Following East Side Tacos")).toBeVisible();
    expect(await count()).toBe(before + 1);

    await page.goto("/dashboard/following");
    await expect(page.getByRole("article").filter({ hasText: "East Side Tacos" })).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "From channels you follow" })).toBeVisible();

    await page.goto("/dashboard/following");
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("article")
      .filter({ hasText: "East Side Tacos" })
      .getByRole("button", { name: "Following" })
      .click();
    await expect(page.getByText("Unfollowed East Side Tacos")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "You're not following anyone yet" })).toBeVisible();
  });

  test("owner: setup with image uploads, settings validation, handle change, followers + notification", async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    const handle = `e2e_shop_${Date.now().toString(36)}`;
    await createChannelViaUi(page, { handle, name: "E2E Gadget Shop", email: uniqueEmail("owner") });
    await shot(page, "p5-setup");

    // Upload: too small is rejected in the browser; valid images are processed into WebP.
    await page.waitForLoadState("networkidle");
    const avatarInput = page.locator('input[type="file"]').nth(1);
    await avatarInput.setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: await png(64, 64) });
    await expect(page.getByText(/too small/)).toBeVisible();
    await avatarInput.setInputFiles({ name: "avatar.png", mimeType: "image/png", buffer: await png(600, 600, 20) });
    await expect(page.getByText("Profile picture updated")).toBeVisible({ timeout: 30_000 });
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: await png(2048, 512, 160) });
    await expect(page.getByText("Cover updated")).toBeVisible({ timeout: 30_000 });
    // A fake image (text with a .png name) is rejected by the server's magic-byte check.
    await avatarInput.setInputFiles({
      name: "evil.png",
      mimeType: "image/png",
      buffer: Buffer.from("<script>alert(1)</script>".repeat(100)),
    });
    // Rejected in the browser (it can't be decoded), or by the server's magic-byte check.
    await expect(page.getByText(/couldn't read that image|isn't a JPG/i).first()).toBeVisible({ timeout: 30_000 });

    await page
      .getByLabel("About your channel")
      .fill("Phone repairs, refurbished phones and accessories in downtown Austin. Same-day screen fixes.");
    await page
      .getByRole("region", { name: "2. Tell buyers about you" })
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.getByText("Channel profile saved")).toBeVisible();

    // Settings: validation for links.
    await page.goto("/business/channel-settings");
    await page.waitForLoadState("networkidle");
    const contact = page.getByRole("region", { name: "Contact & links" });
    await contact.getByLabel("Website").fill("bit.ly/abc");
    await contact.getByLabel("Instagram").fill("https://facebook.com/someone");
    await contact.getByLabel("Phone").fill("12");
    await contact.getByRole("button", { name: "Save changes" }).click();
    await expect(contact.getByText("Use the full address, not a link shortener")).toBeVisible();
    await expect(contact.getByText("Enter your Instagram profile link")).toBeVisible();
    await expect(contact.getByText(/valid phone number/)).toBeVisible();
    await contact.getByLabel("Website").fill("e2e-gadgets.example.com");
    await contact.getByLabel("Instagram").fill("instagram.com/e2egadgets");
    await contact.getByLabel("Phone").fill("+1 512 555 0199");
    await contact.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Contact details saved")).toBeVisible();
    await shot(page, "p5-settings", true);

    // Dashboard reflects setup progress.
    await page.goto("/business/dashboard");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    // All five setup steps done (ZIP 78701 geocodes), so the checklist disappears.
    await expect(page.getByRole("heading", { name: "Finish setting up your channel" })).toHaveCount(0);
    await shot(page, "p5-dashboard", true);

    // Public page shows the new images and description; owner sees "Edit channel", not Follow.
    await page.goto(`/channels/${handle}`);
    await expect(page.getByRole("heading", { level: 1, name: "E2E Gadget Shop" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit channel" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Follow", exact: true })).toHaveCount(0);
    await expect(page.locator(`img[src*="channel_cover"]`).first()).toBeVisible();

    // Someone follows → owner gets a notification and sees them in Followers.
    const fanCtx = await browser.newContext();
    const fan = await fanCtx.newPage();
    await signUpAndVerify(fan, { email: uniqueEmail("fan"), name: "Fiona Fan" });
    await fan.goto(`/channels/${handle}`);
    await fan.waitForLoadState("networkidle");
    await fan.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(fan.getByRole("button", { name: "Following" })).toBeVisible();
    await fanCtx.close();

    await expect(async () => {
      await page.goto("/dashboard/notifications");
      await expect(page.getByText(`Fiona followed @${handle}`)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await page.goto("/business/followers");
    await expect(page.getByText("Fiona Fan")).toBeVisible();
    await expect(page.getByText(/1 person follows/)).toBeVisible();

    // Handle change: old URL redirects; second change within 30 days is blocked.
    const newHandle = `${handle}_x`.slice(0, 30);
    await page.goto("/business/channel-settings#channel-url");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Handle").fill(newHandle);
    await page.getByRole("button", { name: "Change handle" }).click();
    await expect(page.getByText(`Your channel is now @${newHandle}`)).toBeVisible();
    await page.goto(`/channels/${handle}`);
    await expect(page).toHaveURL(new RegExp(`/channels/${newHandle}$`));
    await page.goto("/business/channel-settings");
    await expect(page.getByLabel("Handle")).toBeDisabled();
  });

  test("business pages require a channel and a session", async ({ page }) => {
    await page.goto("/business/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fbusiness%2Fdashboard/);
    await signUpAndVerify(page, { email: uniqueEmail("nochannel") });
    await page.goto("/business/channel-settings");
    await expect(page).toHaveURL(/\/business\/upgrade$/);
  });
});
