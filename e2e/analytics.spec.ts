import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn, signUpAndVerify, uniqueEmail } from "./helpers";

/** Phase 7: analytics. Requires demo data + backfill (pnpm db:seed:demo && pnpm analytics:backfill --days 31). */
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

test.describe("Phase 7 analytics", () => {
  test.skip(
    ({ isMobile }) => isMobile,
    "analytics dashboards are desktop-first; mobile layout is checked in the preview",
  );

  test("seller sees their channel analytics, switches range, toggles the table and exports CSV", async ({ page }) => {
    await as(page, "austin.bikeworks@demo.outlert.test");
    await page.goto("/business/analytics");
    await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
    await expect(page.getByText("Deal views").first()).toBeVisible();
    await expect(page.locator(".recharts-surface").first()).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/business-analytics.png`, fullPage: true });
    await axe(page);

    await page.getByRole("button", { name: "7 days", exact: true }).click();
    await expect(page).toHaveURL(/range=7d/);
    await page
      .getByRole("button", { name: /show table/i })
      .first()
      .click();
    await expect(page.getByRole("table").first()).toBeVisible();

    const res = await page.request.get("/business/analytics/export?range=7d");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect((await res.text()).split("\r\n")[0]).toMatch(/^date,/);
  });

  test("staff with analytics access see platform analytics; members get a 404 and no export", async ({
    page,
    browser,
  }) => {
    await as(page, "moderator@demo.outlert.test");
    await page.goto("/admin/analytics");
    await expect(page.getByRole("heading", { name: "Platform analytics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Popular categories" })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-analytics.png`, fullPage: true });
    await axe(page);
    const ok = await page.request.get("/admin/analytics/export?range=28d");
    expect(ok.status()).toBe(200);

    const ctx = await browser.newContext();
    const member = await ctx.newPage();
    await signUpAndVerify(member, { email: uniqueEmail("noanalytics") });
    // Streamed pages render the not-found UI (status is fixed once the shell streams).
    await member.goto("/admin/analytics");
    await expect(member.getByText(/not found|doesn't exist|couldn't find/i).first()).toBeVisible();
    await expect(member.getByRole("heading", { name: "Platform analytics" })).toHaveCount(0);
    expect((await member.request.get("/admin/analytics/export")).status()).toBe(403);
    expect((await member.request.get("/business/analytics/export")).status()).toBeGreaterThanOrEqual(400);
    await ctx.close();
  });
});
