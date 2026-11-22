import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn, signUpAndVerify, uniqueEmail } from "./helpers";

/** Phase 9: for you, collections, saved searches, verification, categories, share images. Requires demo data. */
const SHOTS = process.env.E2E_SHOTS_DIR;
const PASSWORD = "Outlert-demo-mod-2026";

async function as(page: Page, email: string) {
  await expect(async () => {
    await signIn(page, email, PASSWORD);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 8000 });
  }).toPass({ timeout: 40_000 });
}
async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("[data-sonner-toaster]").analyze();
  expect(
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id} ${v.nodes[0]?.target}`),
  ).toEqual([]);
}

test.describe("Phase 9 personal discovery", () => {
  test.skip(({ isMobile }) => isMobile, "covered on desktop; layouts are responsive and checked in the preview");

  test("For you explains each pick; a new member is asked for interests first", async ({ page, browser }) => {
    await as(page, "austin.bikeworks@demo.outlert.test");
    await page.goto("/for-you");
    await expect(page.getByRole("heading", { name: "For you", level: 1 })).toBeVisible();
    await expect(page.locator("article").first()).toBeVisible();
    await expect(
      page.getByText(/Because you like|which you follow|Close to you|Popular right now|Something different/).first(),
    ).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/for-you.png`, fullPage: true });
    await axe(page);

    const ctx = await browser.newContext();
    const fresh = await ctx.newPage();
    await signUpAndVerify(fresh, { email: uniqueEmail("foryou") });
    await fresh.goto("/for-you");
    await expect(fresh.getByText("Tell us what you like")).toBeVisible();
    await ctx.close();
  });

  test("a member saves a deal to a new collection, shares it, and saves a search", async ({ page }) => {
    await signUpAndVerify(page, { email: uniqueEmail("collector") });
    await page.goto("/channels/mission_coffee_lab");
    await page
      .getByRole("link", { name: /Latte art workshop/ })
      .first()
      .click();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Add to collection" }).click();
    await page.getByRole("button", { name: "New collection" }).click();
    await page.getByLabel("Collection name").fill("Date ideas");
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText("Added to Date ideas")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/dashboard/collections");
    await page.getByRole("link", { name: /Date ideas/ }).click();
    await expect(page.getByRole("heading", { name: "Date ideas", level: 1 })).toBeVisible();
    await expect(page.getByText("Private — only you can see it")).toBeVisible();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("switch", { name: "Share with a link" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Shared — anyone with the link/)).toBeVisible();
    await axe(page);

    await page.goto("/search?q=coffee");
    await page.getByRole("button", { name: "Save search" }).click();
    await expect(page.getByRole("link", { name: /Saved · alerts on/ })).toBeVisible();
    await page.goto("/dashboard/searches");
    await expect(page.getByRole("link", { name: "“coffee”" })).toBeVisible();
    await axe(page);
  });

  test("staff review a business verification with its private document", async ({ page, request }) => {
    // Signed-out visitors are sent to sign in; they never get the file.
    const anon = await request.get("/admin/verifications/x/doc/0", { maxRedirects: 0 });
    expect([307, 401, 403, 404]).toContain(anon.status());

    await as(page, "owner@demo.outlert.test");
    await page.goto("/admin/verifications");
    await expect(page.getByRole("navigation", { name: "Request status" })).toBeVisible();
    const card = page.getByRole("listitem").filter({ hasText: "Lone Star Phone Fix LLC" });
    test.skip((await card.count()) === 0, "demo request already decided (reseed to repeat)");
    await expect(card.getByText("•••• 6721")).toBeVisible();
    await card.getByRole("button", { name: "Show" }).click();
    await expect(card.getByText("0803456721")).toBeVisible();
    const href = await card.getByRole("link", { name: /Document 1/ }).getAttribute("href");
    const doc = await page.request.get(href!);
    expect(doc.headers()["content-type"]).toBe("application/pdf");
    expect(doc.headers()["cache-control"]).toContain("no-store");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-verifications.png`, fullPage: true });
    await axe(page);
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(/Approved\. The badge is live/).first()).toBeVisible();

    await page.goto("/admin/categories");
    await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible();
    await axe(page);
  });

  test("deals and channels have generated share images", async ({ page, request }) => {
    await page.goto("/channels/pixelpeak_store");
    const og = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(og).toBeTruthy();
    const cu = new URL(og!);
    const img = await request.get(cu.pathname + cu.search);
    expect(img.status()).toBe(200);
    expect(img.headers()["content-type"]).toContain("image/png");
    await page
      .getByRole("link", { name: /Sony WH-1000XM5/ })
      .first()
      .click();
    const dealOg = await page.locator('meta[property="og:image"]').getAttribute("content");
    const du = new URL(dealOg!);
    const dimg = await request.get(du.pathname + du.search);
    expect(dimg.status()).toBe(200);
    expect(dimg.headers()["content-type"]).toContain("image/png");
  });
});
