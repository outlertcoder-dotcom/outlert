import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn, signUpAndVerify, uniqueEmail } from "./helpers";

/** Phase 8: reports, appeals, admin panel. Requires demo data (pnpm db:seed:demo). */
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

test.describe("Phase 8 trust & safety", () => {
  test.skip(({ isMobile }) => isMobile, "admin tools are desktop-first; the report dialog is covered on desktop");

  test("a member reports a deal; staff see it grouped and close it", async ({ page, browser }) => {
    await signUpAndVerify(page, { email: uniqueEmail("reporter") });
    await page.goto("/channels/pixelpeak_store");
    await page
      .getByRole("link", { name: /Sony WH-1000XM5/ })
      .first()
      .click();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Report" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Report this deal" })).toBeVisible();
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByText("Choose a reason.")).toBeVisible();
    await dialog.getByText("Misleading price or discount").click();
    await dialog.getByLabel(/Details/).fill("Same price everywhere for months.");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/report-dialog.png` });
    await axe(page);
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByText("Thanks for letting us know")).toBeVisible();

    const ctx = await browser.newContext();
    const mod = await ctx.newPage();
    await as(mod, "moderator@demo.outlert.test");
    await mod.goto("/admin/reports?kind=deal");
    const card = mod.getByRole("listitem").filter({ has: mod.getByRole("heading", { name: /Sony WH-1000XM5/ }) });
    await expect(card).toBeVisible();
    await expect(card.getByText("Misleading price or discount").first()).toBeVisible();
    if (SHOTS) await mod.screenshot({ path: `${SHOTS}/admin-reports.png`, fullPage: true });
    await axe(mod);
    await card.getByRole("button", { name: "No violation" }).click();
    await mod.getByRole("dialog").getByRole("button", { name: "Close reports" }).click();
    await expect(mod.getByText("Reports closed")).toBeVisible();
    await ctx.close();
  });

  test("admin areas are hidden from members and owner-only pages from admins", async ({ page, browser }) => {
    await signUpAndVerify(page, { email: uniqueEmail("nosy") });
    for (const path of ["/admin/reports", "/admin/team"]) {
      await page.goto(path);
      await expect(page.getByText(/not found|doesn't exist|couldn't find/i).first()).toBeVisible();
    }
    const ctx = await browser.newContext();
    const mod = await ctx.newPage();
    await as(mod, "moderator@demo.outlert.test");
    await mod.goto("/admin/settings");
    await expect(mod.getByText(/not found|doesn't exist|couldn't find/i).first()).toBeVisible();
    await mod.goto("/admin/users");
    await expect(mod.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();
    await ctx.close();
  });

  test("owner manages the team and settings; every change lands in the audit log", async ({ page }) => {
    await as(page, "owner@demo.outlert.test");
    await page.goto("/admin/team");
    await expect(page.getByRole("heading", { name: "Team" })).toBeVisible();
    await expect(page.getByText("Riley Analyst")).toBeVisible();
    await axe(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-team.png`, fullPage: true });

    await page.goto("/admin/settings");
    const field = page.getByLabel("Appeal window");
    const before = await field.inputValue();
    await field.fill("2");
    await field.locator("xpath=ancestor::form").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Enter a number from 7 to 180/)).toBeVisible();
    await field.fill(before === "31" ? "30" : "31");
    await field.locator("xpath=ancestor::form").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Appeal window saved")).toBeVisible();
    await axe(page);

    await page.goto("/admin/audit?action=settings.");
    await expect(page.getByRole("cell", { name: "settings.update" }).first()).toBeVisible();
  });

  test("another admin decides an appeal; overturning puts the deal back", async ({ page }) => {
    await as(page, "moderator@demo.outlert.test");
    await page.goto("/admin/appeals");
    await expect(page.getByRole("navigation", { name: "Appeal status" })).toBeVisible();
    const open = page.getByRole("listitem").filter({ hasText: "Wireless earbuds $39" });
    test.skip((await open.count()) === 0, "demo appeal already decided in an earlier run (reseed to repeat)");
    await axe(page);
    await open.getByLabel("Reply to the member").fill("The invoice and FCC ID check out. Sorry about that.");
    await open.getByRole("button", { name: /Overturn/ }).click();
    await expect(page.getByText(/Overturned\. The member has been told/).first()).toBeVisible();
    await page.goto("/channels/pixelpeak_store");
    await expect(page.getByRole("link", { name: /Wireless earbuds \$39/ }).first()).toBeVisible();
  });
});
