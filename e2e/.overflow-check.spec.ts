import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Temporary diagnostic: what overflows a 390 px screen on the profile page with the time-zone sheet open?
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const wide = () =>
  [...document.querySelectorAll<HTMLElement>("body *")]
    .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && el.getClientRects().length)
    .slice(0, 12)
    .map((el) => `${el.tagName.toLowerCase()}#${el.id}.${String(el.className).slice(0, 80)} right=${Math.round(el.getBoundingClientRect().right)}`);

test("overflow on profile at 390px", async ({ page }) => {
  test.setTimeout(180_000);
  await expect(async () => {
    await signIn(page, "austin.bikeworks@demo.outlert.test", "Outlert-demo-mod-2026");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  for (const path of ["/dashboard/settings", "/business/channel-settings", "/business/deals/new", "/business/upgrade"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.info(path, "overflow", sw, "vv", await page.evaluate(() => `${window.visualViewport?.offsetLeft}/${window.scrollX}/${document.scrollingElement?.scrollLeft}`));
  }
  await page.goto("/dashboard/settings");
  await page.waitForLoadState("networkidle");
  const vv = () => page.evaluate(() => `scale=${window.visualViewport?.scale} left=${window.visualViewport?.offsetLeft} active=${document.activeElement?.tagName}/${(document.activeElement as HTMLElement | null)?.getAttribute("aria-label")} fs=${getComputedStyle(document.activeElement!).fontSize}`);
  await page.getByRole("button", { name: /^Time zone\b/ }).click();
  await page.waitForTimeout(500);
  console.info("after open:", await vv());
  await page.keyboard.type("dubai");
  await page.waitForTimeout(400);
  console.info("after typing:", await vv());
  await page.getByRole("combobox", { name: /Search time zone/ }).fill("dubai");
  console.info("after fill:", await vv());
  await page.waitForTimeout(400);
  console.info("sheet open: scrollX", await page.evaluate(() => window.scrollX), "vv offsetLeft", await page.evaluate(() => window.visualViewport?.offsetLeft), JSON.stringify(await page.evaluate(wide)));
});

test("existing sheet for comparison", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/deals");
  await page.waitForLoadState("networkidle");
  const vv = () => page.evaluate(() => `left=${window.visualViewport?.offsetLeft} top=${window.visualViewport?.offsetTop} scrollY=${window.scrollY} docW=${document.documentElement.scrollWidth} bodyW=${document.body.scrollWidth} inner=${window.innerWidth} bodyStyle=${document.body.getAttribute("style")}`);
  console.info("deals before:", await vv());
  await page.getByRole("button", { name: /Filters/ }).first().click();
  await page.waitForTimeout(600);
  console.info("filter sheet open:", await vv());
  await page.keyboard.press("Escape");
  await expect(async () => {
    await signIn(page, "austin.bikeworks@demo.outlert.test", "Outlert-demo-mod-2026");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  await page.goto("/dashboard/settings");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  console.info("settings before:", await vv());
  await page.getByRole("button", { name: /^Time zone\b/ }).click();
  await page.waitForTimeout(600);
  console.info("tz sheet open:", await vv());
  console.info("wide in dialog:", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[role=dialog] *")].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 || el.getBoundingClientRect().left < -1).slice(0, 8).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)} l=${Math.round(el.getBoundingClientRect().left)} r=${Math.round(el.getBoundingClientRect().right)} sw=${el.scrollWidth}`))));
  console.info("dialog box:", await page.evaluate(() => { const d = document.querySelector<HTMLElement>("[role=dialog]"); const r = d?.getBoundingClientRect(); return `${r?.left}/${r?.right}/${r?.width} sw=${d?.scrollWidth} style=${d?.getAttribute("style")}`; }));
});
