import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

test.describe.configure({ timeout: 180_000 });

/** Phase 10: accessibility, layout and security-header sweep across key pages on every device. Requires demo data. */
const PASSWORD = "Outlert-demo-mod-2026";

async function check(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const res = await page.goto(path);
  await page.waitForLoadState("networkidle");
  expect(res?.status(), path).toBeLessThan(400);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("[data-sonner-toaster]").analyze();
  expect(
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${path} ${v.id} ${v.nodes[0]?.target}`),
  ).toEqual([]);
  // No sideways scrolling on any device. Compare with the device width: on phones the browser widens
  // the layout viewport (innerWidth) to fit overflowing content, which would hide the problem.
  const deviceWidth = page.viewportSize()!.width;
  const overflow = await page.evaluate((w) => Math.max(document.documentElement.scrollWidth, window.innerWidth) - w, deviceWidth);
  expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(1);
  expect(errors, `${path} page errors`).toEqual([]);
}

test("public pages are accessible, fit the screen and run without errors", async ({ page }) => {
  for (const path of [
    "/",
    "/deals",
    "/trending",
    "/channels",
    "/categories",
    "/search?q=bike",
    "/channels/east_side_tacos",
    "/channels/east_side_tacos?tab=about",
    "/signup",
    "/privacy",
  ])
    await check(page, path);
  await page.goto("/channels/east_side_tacos");
  await page.locator("article a").first().click();
  await page.waitForLoadState("networkidle");
  await check(page, new URL(page.url()).pathname);
});

test("signed-in pages are accessible and fit the screen", async ({ page }) => {
  await expect(async () => {
    await signIn(page, "austin.bikeworks@demo.outlert.test", PASSWORD);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  for (const path of [
    "/for-you",
    "/dashboard",
    "/dashboard/collections",
    "/dashboard/searches",
    "/dashboard/standing",
    "/dashboard/notifications",
    "/business/dashboard",
    "/business/analytics",
    "/business/verification",
    "/dashboard/settings",
    "/business/channel-settings",
    "/business/deals/new",
  ])
    await check(page, path);
});

test("responses carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("base-uri 'self'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
  const report = await request.post("/api/csp-report", {
    data: { "csp-report": { "violated-directive": "script-src", "blocked-uri": "https://evil.example" } },
  });
  expect(report.status()).toBe(204);
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
});
