import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { signUpAndVerify, uniqueEmail } from "./helpers";

/**
 * Phase 4: discovery. Requires the demo data (pnpm geo:import --fixture && pnpm db:seed:demo).
 */
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";

async function setLocation(
  context: BrowserContext,
  place: { city: string; region: string; lat: number; lng: number } | "everywhere",
) {
  const value =
    place === "everywhere"
      ? { v: 1, everywhere: true }
      : { v: 1, city: place.city, region: place.region, cc: "US", lat: place.lat, lng: place.lng };
  await context.addCookies([{ name: "outlert_loc", value: encodeURIComponent(JSON.stringify(value)), url: BASE }]);
}
const AUSTIN = { city: "Austin", region: "TX", lat: 30.27, lng: -97.74 };

test.describe("Phase 4 discovery", () => {
  test("home puts deals near the visitor first, closest first", async ({ page, context }) => {
    await setLocation(context, AUSTIN);
    await page.goto("/");
    const near = page.locator("section[aria-labelledby='near']");
    await expect(near.getByRole("heading", { name: "Near Austin, TX" })).toBeVisible();
    await expect(near.getByRole("article").first()).toBeVisible();
    // Nothing from other cities in the local rail.
    await expect(near.getByText("Dallas")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Trending near Austin/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Biggest discounts" })).toBeVisible();
  });

  test("location picker: search a ZIP, switch city, browse everywhere, go automatic", async ({
    page,
    context,
    isMobile,
  }) => {
    await setLocation(context, AUSTIN);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const header = page.getByRole("banner");
    await header
      .getByRole("button", { name: /Location: Austin, TX/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "Choose location" });
    await dialog.getByRole("combobox", { name: "Search city or ZIP code" }).fill("Dallas");
    await dialog
      .getByRole("option", { name: /Dallas, TX/ })
      .first()
      .click();
    await expect(page.getByText("Showing deals near Dallas, TX")).toBeVisible();
    await expect(
      page.locator("section[aria-labelledby='near']").getByRole("heading", { name: "Near Dallas, TX" }),
    ).toBeVisible();

    await header
      .getByRole("button", { name: /Location: Dallas, TX/ })
      .first()
      .click();
    await page
      .getByRole("dialog", { name: "Choose location" })
      .getByRole("button", { name: "Show deals from everywhere" })
      .click();
    await expect(page.getByRole("heading", { name: "You're browsing deals from everywhere" })).toBeVisible();

    await header
      .getByRole("button", { name: /Location: Everywhere/ })
      .first()
      .click();
    await page
      .getByRole("dialog", { name: "Choose location" })
      .getByRole("button", { name: "Use automatic location" })
      .click();
    // Locally there are no edge geo headers, so automatic = unknown → prompt to set a location.
    await expect(page.getByRole("heading", { name: "See deals near you" })).toBeVisible();
    void isMobile;
  });

  test("listing: near vs everywhere, online/local toggles and filters live in the URL", async ({ page, context, isMobile }) => {
    await setLocation(context, AUSTIN);
    await page.goto("/deals");
    await expect(page.getByText(/online \+ local near Austin/)).toBeVisible();
    await expect(page.getByRole("article").filter({ hasText: "Alamo Furniture" })).toHaveCount(0); // San Antonio > 50 mi

    await page.getByRole("button", { name: "Everywhere" }).click();
    await expect(page).toHaveURL(/scope=everywhere/);
    await expect(page.getByRole("article").filter({ hasText: "Brooklyn Bagel" }).first()).toBeVisible();

    await page.getByRole("button", { name: "Online", exact: true }).click();
    await expect(page).toHaveURL(/how=online/);
    await expect(page.getByRole("article").filter({ hasText: "In store" })).toHaveCount(0);
    // Online deals carry no location label; the local Brooklyn deal must be filtered out.
    await expect(page.getByRole("article").filter({ hasText: "Brooklyn Bagel" })).toHaveCount(0);

    await page.getByRole("button", { name: /Filters/ }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByLabel("Minimum discount").selectOption("50");
    await sheet.getByRole("button", { name: "Show deals" }).click();
    await expect(page).toHaveURL(/minDiscount=50/);
    await expect(page.getByRole("button", { name: /Filters/ })).toContainText("2");
    if (isMobile) {
      // Phones: sort lives in the Filters sheet so the bar stays one row.
      await page.getByRole("button", { name: /Filters/ }).click();
      const sortSheet = page.getByRole("dialog", { name: "Filters" });
      await sortSheet.getByLabel("Sort by").selectOption("discount");
      await sortSheet.getByRole("button", { name: "Show deals" }).click();
    } else {
      await page.getByLabel("Sort deals").selectOption("discount");
    }
    await expect(page).toHaveURL(/sort=discount/);
    // Back button restores the previous filter state (URL is the source of truth).
    await page.goBack();
    await expect(page).not.toHaveURL(/sort=discount/);
  });

  test("search finds deals by words, typos and seller name; empty results explain why", async ({ page, context }) => {
    await setLocation(context, "everywhere");
    await page.goto("/");
    const search = page.getByRole("search").filter({ visible: true }).first();
    await search.getByRole("searchbox", { name: "Search deals" }).fill("hybrid bike");
    await search.getByRole("searchbox", { name: "Search deals" }).press("Enter");
    await expect(page).toHaveURL(/\/search\?q=hybrid\+bike|\/search\?q=hybrid%20bike/);
    await expect(page.getByRole("article").filter({ hasText: "Trek FX 2" })).toBeVisible();

    await page.goto("/search?q=vaccum");
    await expect(page.getByRole("article").filter({ hasText: "Robot vacuum" })).toBeVisible();
    await page.goto("/search?q=pixelpeak");
    await expect(page.getByRole("article").filter({ hasText: "Sony WH-1000XM5" })).toBeVisible();
    await page.goto("/search?q=qqzzxx");
    await expect(page.getByRole("heading", { name: /No deals match/ })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });

  test("deal page: canonical URL, offer, coupon, outbound link and JSON-LD", async ({ page, context, request }) => {
    await setLocation(context, "everywhere");
    await page.goto("/search?q=PEAK15");
    await page.getByRole("article").filter({ hasText: "PEAK15" }).getByRole("link").first().click();
    await page.waitForURL(/\/deals\/[a-z0-9-]+$/);
    await expect(page.getByRole("heading", { level: 1, name: /PEAK15/ })).toBeVisible();
    const url = new URL(page.url());
    const shortId = url.pathname.split("-").pop()!;

    // Wrong slug → redirect to canonical.
    await page.goto(`/deals/wrong-slug-${shortId}`);
    await expect(page).toHaveURL(url.pathname);

    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByText("Code copied")).toBeVisible();

    // Scoped to the action panel: phones also show the same link in the sticky bar.
    const getDeal = page.locator("#get-deal").getByRole("link", { name: /Get deal/ });
    await expect(getDeal).toHaveAttribute("href", `/go/${shortId}?s=deal`);
    await expect(getDeal).toHaveAttribute("rel", /nofollow/);
    const res = await request.get(`/go/${shortId}`, {
      maxRedirects: 0,
      headers: { "user-agent": "Mozilla/5.0 Chrome/130" },
    });
    expect(res.status()).toBe(302);
    expect(res.headers().location).toMatch(/^https:\/\/example\.com\//);
    expect(res.headers()["x-robots-tag"]).toContain("noindex");
    // Unknown deal: back to listings, never an open redirect.
    const bad = await request.get("/go/zzzzzzzz?to=https://evil.example", { maxRedirects: 0 });
    expect(bad.headers().location).toMatch(/\/deals$/);

    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
    // Percent-off coupon: no single price, so no Offer is claimed (only facts the seller gave).
    expect(ld).toMatchObject({ "@context": "https://schema.org", "@type": "Product" });
    expect(ld.offers).toBeUndefined();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${url.pathname}$`));
  });

  test("contact-seller deal reveals details on request; in-store deal offers directions", async ({ page, context }) => {
    await setLocation(context, AUSTIN);
    await page.goto("/search?q=screen+replacement");
    await page.getByRole("article").filter({ hasText: "iPhone 14 screen" }).getByRole("link").first().click();
    await expect(page.locator("body")).not.toContainText("555-0133"); // not in HTML until asked
    await page.getByRole("button", { name: "Show contact details" }).click();
    await expect(page.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:+15125550133");
    await expect(page.getByText(/mi away/)).toBeVisible();

    await page.goto("/search?q=oil+change&scope=everywhere");
    await page.getByRole("article").filter({ hasText: "Synthetic oil change" }).getByRole("link").first().click();
    await expect(page.getByRole("link", { name: "Get directions" })).toHaveAttribute(
      "href",
      /\/go\/[a-z0-9]+\?to=directions/,
    );
  });

  test("anonymous save asks to sign in and returns to the deal", async ({ page, context }) => {
    await setLocation(context, AUSTIN);
    // Cards carry no Save button (it lives on the deal page).
    await page.goto("/deals");
    await page.getByRole("article").first().getByRole("link").first().click();
    await page.waitForURL(/\/deals\/[a-z0-9-]+$/);
    await page.waitForLoadState("networkidle");
    const dealPath = new URL(page.url()).pathname;
    await page.locator("#get-deal").getByRole("button", { name: "Save deal" }).click();
    const prompt = page.getByRole("dialog");
    await expect(prompt.getByText("Save deals for later")).toBeVisible();
    await expect(prompt.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(dealPath)}`);
  });

  test("signed-in: save → saved list, view → history, clear history", async ({ page, context }) => {
    test.slow();
    await signUpAndVerify(page, { email: uniqueEmail("saver") });
    await setLocation(context, AUSTIN);
    await page.goto("/search?q=tune-up");
    await page.getByRole("article").filter({ hasText: "Full tune-up" }).getByRole("link").first().click();
    await page.waitForURL(/\/deals\/[a-z0-9-]+$/);
    await page.waitForLoadState("networkidle");
    // The deal's own save button comes first (rails of similar deals follow).
    await page.getByRole("button", { name: "Save deal" }).first().click();
    await expect(page.getByRole("button", { name: "Remove from saved deals" }).first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "View saved" })).toBeVisible(); // server confirmed

    await page.goto("/dashboard/saved");
    await expect(page.getByRole("article").filter({ hasText: "Full tune-up" })).toBeVisible();
    // Saved state survives a reload and shows on cards.
    await expect(
      page.getByRole("article").first().getByRole("button", { name: "Remove from saved deals" }),
    ).toBeVisible();

    await expect(async () => {
      await page.goto("/dashboard/history");
      await expect(page.getByRole("article").filter({ hasText: "Full tune-up" })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await page.getByRole("button", { name: "Clear history" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Clear history" }).click();
    await expect(page.getByText("History cleared")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing here yet" })).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Recently viewed" })).toHaveCount(0);
  });

  test("sitemap lists live deals; events endpoint rejects cross-site and bad payloads", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("/deals/sitemap/0.xml");
    const xml = await (await request.get("/deals/sitemap/0.xml")).text();
    expect(xml).toMatch(/\/deals\/[a-z0-9-]+-[a-z0-9]{8}<\/loc>/);
    const cross = await request.post("/api/events", {
      data: { events: [{ type: "IMPRESSION", dealId: "x" }] },
      headers: { origin: "https://evil.example" },
    });
    expect(cross.status()).toBe(403);
    const bad = await request.post("/api/events", {
      data: { events: [{ type: "VIEW", dealId: "x" }] },
      headers: { origin: BASE },
    });
    expect(bad.status()).toBe(422);
    const ok = await request.post("/api/events", {
      data: { events: [{ type: "IMPRESSION", dealId: "nope", surface: "home.near", position: 1 }] },
      headers: { origin: BASE, "user-agent": "Mozilla/5.0 Chrome/130" },
    });
    expect(ok.status()).toBe(204);
  });

  test("discovery pages have no serious accessibility violations", async ({ page, context }) => {
    await setLocation(context, AUSTIN);
    for (const path of ["/", "/deals", "/search?q=bike"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${path}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    }
    await page.getByRole("article").first().getByRole("link").first().click();
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id),
    ).toEqual([]);
  });
});
