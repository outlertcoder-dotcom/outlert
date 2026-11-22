import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { createChannelViaUi, signIn, signUpAndVerify, uniqueEmail } from "./helpers";

/** Phase 6: deal management + review queue. Requires demo data (pnpm db:seed:demo). */
const SHOTS = process.env.E2E_SHOTS_DIR;
const MODERATOR = { email: "moderator@demo.outlert.test", password: "Outlert-demo-mod-2026" };

async function photo(hue: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="100%" height="100%" fill="hsl(${hue} 60% 50%)"/><circle cx="600" cy="450" r="260" fill="#fff" opacity=".35"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}
async function shot(page: Page, name: string, fullPage = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}
async function signInModerator(page: Page) {
  // Retry once if the click landed before the form hydrated.
  await expect(async () => {
    await signIn(page, MODERATOR.email, MODERATOR.password);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 8000 });
  }).toPass({ timeout: 40_000 });
}
function inTwoWeeks() {
  const d = new Date(Date.now() + 14 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T18:00`;
}

test.describe("Phase 6 deals", () => {
  test.skip(
    ({ isMobile }) => isMobile,
    "seller and moderator tools are desktop-first; editor layout is covered by axe on desktop",
  );

  test("seller creates a deal with photos, it's reviewed, approved, goes live, then is paused and resumed", async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    const handle = `e2e_deals_${Date.now().toString(36)}`;
    await createChannelViaUi(page, { handle, name: "E2E Deal Shop", email: uniqueEmail("dealer") });

    await page.goto("/business/deals");
    await expect(page.getByRole("heading", { name: "Post your first deal" })).toBeVisible();
    await page.getByRole("link", { name: "Create a deal" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "New deal" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    // Publishing an empty form shows errors on the fields.
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
    await expect(page.getByLabel("Title", { exact: true })).toHaveAttribute("aria-invalid", "true");

    const title = `Pixel 8 screen repair special ${Date.now() % 10000}`;
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByText("Service", { exact: true }).click();
    await page.getByLabel("Category").selectOption({ label: "Phones & Tablets" });
    await page
      .getByLabel("Description")
      .fill(
        "Genuine OLED screen replacement for Pixel 8, done while you wait in about 45 minutes. Includes a 6-month warranty.",
      );
    await page.getByLabel("Original price").fill("249");
    await page.getByLabel("Deal price").fill("149");
    await expect(page.getByRole("status").filter({ hasText: "40% off" })).toBeVisible();
    // The preview card updates live.
    await expect(page.getByRole("complementary", { name: "Card preview" })).toContainText(title);

    await page.getByRole("button", { name: "Add photos" }).click();
    await page.locator('input[type="file"][multiple]').setInputFiles([
      { name: "front.jpg", mimeType: "image/jpeg", buffer: await photo(200) },
      { name: "side.jpg", mimeType: "image/jpeg", buffer: await photo(30) },
    ]);
    await expect(page.getByRole("list", { name: "Deal photos" }).getByRole("img")).toHaveCount(2, { timeout: 30_000 });
    await page.getByLabel("Description for photo 1").fill("Pixel 8 with a new screen");
    await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
    await page.getByLabel("Ends (optional)").fill(inTwoWeeks());

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved")).toBeVisible();
    await expect(page).toHaveURL(/\/business\/deals\/[^/]+\/edit$/);
    await shot(page, "p6-editor", true);

    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByText("Sent for review.")).toBeVisible();
    await expect(page).toHaveURL(/tab=review/);
    const row = page.getByRole("listitem").filter({ hasText: title });
    await expect(row.getByText("In review")).toBeVisible();
    await shot(page, "p6-deals-list");

    // Moderator approves it.
    const modCtx = await browser.newContext();
    const mod = await modCtx.newPage();
    await signInModerator(mod);
    await mod.goto("/admin/moderation");
    await expect(mod.getByRole("heading", { name: "Review queue" })).toBeVisible();
    const item = mod.getByRole("listitem").filter({ hasText: title });
    await expect(item.getByText("Reviewed because the channel is new.")).toBeVisible();
    await shot(mod, "p6-review-queue", true);
    await item.getByRole("button", { name: "Approve" }).click();
    await expect(mod.getByText(`Approved “${title}”`)).toBeVisible();
    await expect(mod.getByRole("listitem").filter({ hasText: title })).toHaveCount(0); // leaves the queue
    await modCtx.close();

    // Seller: notified, deal live, public page shows the photo the seller chose as cover.
    await expect(async () => {
      await page.goto("/dashboard/notifications");
      await expect(page.getByText(`Your deal is live: ${title}`)).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await page.goto("/business/deals?tab=live");
    const liveRow = page.getByRole("listitem").filter({ hasText: title });
    await expect(liveRow.getByText("Live", { exact: true })).toBeVisible();
    const viewHref = await (async () => {
      await liveRow.getByRole("button", { name: `Actions for ${title}` }).click();
      const href = await page.getByRole("menuitem", { name: "View on Outlert" }).getAttribute("href");
      await page.keyboard.press("Escape");
      return href!;
    })();
    const pub = await page.context().newPage();
    await pub.goto(viewHref);
    await expect(pub.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pub.getByText("-40%").first()).toBeVisible();
    await expect(pub.locator('img[src*="deal_image"]').first()).toBeVisible();
    await shot(pub, "p6-public-deal");

    // Pause hides it; resume brings it back.
    await liveRow.getByRole("button", { name: `Actions for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await expect(page.getByText("Deal paused")).toBeVisible();
    await pub.reload();
    await expect(pub.getByRole("heading", { level: 1, name: title })).toHaveCount(0);
    await page.goto("/business/deals?tab=paused");
    await page.getByRole("button", { name: `Actions for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Resume" }).click();
    await expect(page.getByText("Deal is live again")).toBeVisible();
    await pub.reload();
    await expect(pub.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await pub.close();

    // Duplicate creates a draft copy.
    await page.goto("/business/deals?tab=live");
    await page.getByRole("button", { name: `Actions for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.getByText("Copied to a new draft")).toBeVisible();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(`${title} (copy)`);
  });

  test("moderator rejects a risky deal with a reason; risk signals are shown", async ({ page }) => {
    await signInModerator(page);
    await page.goto("/admin/moderation");
    await expect(page.getByText(/\d+ waiting|Nothing to review/)).toBeVisible();
    const item = page.getByRole("listitem").filter({ hasText: "AirPods Pro 2 sealed box" });
    test.skip((await item.count()) === 0, "demo risky deal already reviewed in this database");
    await expect(item.getByText("Asks for gift cards, wire transfer or crypto")).toBeVisible();
    await item.getByRole("button", { name: "Reject…" }).click();
    await item.getByLabel("Reason").selectOption("OFF_PLATFORM_PAYMENT");
    await expect(item.getByText(/Seller sees: Deals can't ask buyers to pay by gift card/)).toBeVisible();
    await item.getByRole("button", { name: "Reject deal" }).click();
    await expect(page.getByText("Rejected “AirPods Pro 2 sealed box $59”")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "AirPods Pro 2 sealed box" })).toHaveCount(0);
  });

  test("review queue is invisible to regular users; pricing rules are enforced in the editor", async ({ page }) => {
    await signUpAndVerify(page, { email: uniqueEmail("nomod") });
    const res = await page.goto("/admin/moderation");
    await expect(page.getByText(/not found|doesn't exist|couldn't find/i).first()).toBeVisible();
    expect(res?.status()).toBeLessThan(500);

    const handle = `e2e_price_${Date.now().toString(36)}`;
    await page.context().clearCookies();
    await createChannelViaUi(page, { handle, name: "E2E Price Shop", email: uniqueEmail("pricer") });
    await page.goto("/business/deals/new");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Title", { exact: true }).fill("Price check deal");
    await page.getByLabel("Category").selectOption({ label: "Phones & Tablets" });
    await page.getByLabel("Original price").fill("100");
    await page.getByLabel("Deal price").fill("150");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("The deal price can't be higher than the original price")).toBeVisible();
    await page.getByLabel("Deal price").fill("8");
    await expect(page.getByText(/Discounts this large are checked by our team/)).toBeVisible();
    // Toasts animate in and out; they're checked elsewhere at rest.
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("[data-sonner-toaster]").analyze();
    expect(
      r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id} ${v.nodes[0]?.target}`),
    ).toEqual([]);
  });
});
