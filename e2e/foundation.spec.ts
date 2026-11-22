import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Phase 2 foundation", () => {
  test("home renders hero and live categories from the database", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Deals from the shops");
    const grid = page
      .getByRole("region", { name: "Browse by category" })
      .or(page.locator("section[aria-labelledby='browse-heading']"));
    await expect(grid.getByRole("link", { name: /Electronics/ })).toBeVisible();
  });

  test("category page shows breadcrumb, subcategories and deals (or an empty state)", async ({ page }) => {
    await page.goto("/categories/electronics?scope=everywhere");
    await expect(page.getByRole("heading", { level: 1, name: "Electronics" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Subcategories" }).getByRole("link", { name: "Gaming" })).toBeVisible();
    // Demo data: subcategory deals roll up into the parent category.
    await expect(page.getByRole("article").first()).toBeVisible();
    await page.getByRole("list", { name: "Subcategories" }).getByRole("link", { name: "Gaming" }).click();
    await expect(page).toHaveURL(/\/categories\/gaming$/);
    await expect(page.getByText("No deals match these filters")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Electronics" }),
    ).toBeVisible();
  });

  test("unknown category renders not-found and is excluded from search engines", async ({ page }) => {
    await page.goto("/categories/does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });

  test("protected areas redirect anonymous visitors to login with a safe return path", async ({ request }) => {
    for (const path of ["/dashboard", "/business/deals", "/admin", "/owner"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(res.headers().location).toContain(`/login?next=${encodeURIComponent(path)}`);
    }
  });

  test("health endpoint reports database ok", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", checks: { database: "ok" } });
  });

  test("security headers are present", async ({ request }) => {
    const res = await request.get("/");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
  });

  test("theme can be switched to dark and persists across navigation", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitem", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.goto("/categories");
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("no serious accessibility violations on key pages (light and dark)", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      for (const path of [
        "/",
        "/categories",
        "/categories/electronics",
        "/login",
        "/signup",
        "/forgot-password",
        "/terms",
      ]) {
        await page.goto(path);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious, `${theme} ${path}: ${serious.map((v) => v.id).join(", ")}`).toEqual([]);
      }
    }
  });
});

test.describe("responsive navigation", () => {
  test("desktop shows the side rail, phones show the bottom tab bar", async ({ page, isMobile }) => {
    await page.goto("/");
    const rail = page.locator("aside").getByRole("navigation", { name: "Primary" });
    const tabs = page.locator("nav.fixed").filter({ has: page.getByRole("link", { name: "Home" }) });
    if (isMobile) {
      await expect(rail).toBeHidden();
      await expect(tabs).toBeVisible();
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("dialog").getByRole("link", { name: "Travel" }).click();
      await expect(page).toHaveURL(/\/categories\/travel$/);
    } else {
      await expect(rail).toBeVisible();
      await expect(tabs).toBeHidden();
    }
  });
});
