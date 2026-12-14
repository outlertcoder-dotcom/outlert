import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Server code reads request headers for analytics context; give it a real browser UA.
const headerBag = new Headers({
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
  "x-forwarded-for": "203.0.113.9",
});
vi.mock("next/headers", () => ({ headers: async () => headerBag, cookies: async () => ({ get: () => undefined }) }));

import { PAGE_SIZE, parseFilters } from "@/lib/deals/filters";
import { dedupeKeyFor, recordEvents, visitorIdFor } from "@/server/modules/analytics/events";
import { recomputeTrending } from "@/server/modules/analytics/trending";
import { recordDealView, revealContact, setSaved } from "@/server/modules/deals/engagement";
import { getPublicDeal, listDeals, nearbyDeals, toCard } from "@/server/modules/deals/queries";
import { planSearch, resolveQueryPlace, searchDealIds } from "@/server/modules/deals/search";
import { lookupPostalCode, nearestPlace, searchPlaces } from "@/server/modules/geo/service";
import { fixtureRows, loadCities } from "../../scripts/import-cities";
import { loadFixture } from "../../scripts/import-postal-codes";
import { createCategory, createUser, db, resetDatabase } from "./helpers";

const AUSTIN = { lat: 30.2672, lng: -97.7431, city: "Austin", region: "TX" };
let seq = 0;
let ctx: { userId: string; catId: string; childCatId: string };

async function makeChannel(
  opts: {
    where?: { city: string; region: string; lat: number; lng: number; line1?: string } | null;
    showAddress?: boolean;
    phone?: string;
  } = {},
) {
  const owner = await createUser();
  const address = opts.where
    ? await db().address.create({
        data: {
          city: opts.where.city,
          region: opts.where.region,
          countryCode: "US",
          latitude: opts.where.lat,
          longitude: opts.where.lng,
          line1: opts.where.line1 ?? null,
          postalCode: "78701",
        },
      })
    : null;
  const channel = await db().channel.create({
    data: {
      ownerId: owner.id,
      handle: `ch_${++seq}_${Date.now() % 100000}`,
      name: `Channel ${seq}`,
      addressId: address?.id ?? null,
      showAddress: opts.showAddress ?? false,
      phoneE164: opts.phone ?? null,
    },
  });
  return { owner, channel };
}

async function makeDeal(channelId: string, authorId: string, over: Record<string, unknown> = {}) {
  return db().deal.create({
    data: {
      shortId: `t${(++seq).toString(36).padStart(7, "0")}`,
      slug: "deal",
      channelId,
      authorId,
      categoryId: ctx.childCatId,
      title: `Deal ${seq}`,
      description: "desc",
      dealType: "PHYSICAL_PRODUCT",
      redemptionMethod: "IN_STORE",
      offerKind: "OTHER",
      status: "PUBLISHED",
      publishedAt: new Date(Date.now() - seq * 60_000),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      ...over,
    },
  });
}

beforeAll(async () => {
  await resetDatabase();
  await loadFixture(db());
  const parent = await createCategory("electronics-t");
  const child = await createCategory("phones-t", parent.id);
  ctx = { userId: (await createUser()).id, catId: parent.id, childCatId: child.id };
});

describe("geo service", () => {
  it("looks up ZIPs, searches by prefix, finds the nearest place", async () => {
    expect(await lookupPostalCode("US", "78701-1234")).toMatchObject({ city: "Austin", region: "TX" });
    const places = await searchPlaces("aus");
    expect(places[0]).toMatchObject({ city: "Austin", region: "TX" });
    expect(await searchPlaces("787")).not.toHaveLength(0);
    expect(await nearestPlace({ lat: 30.3, lng: -97.75 })).toMatchObject({ city: "Austin" });
    // Middle of the ocean: nothing within range.
    expect(await nearestPlace({ lat: 0, lng: -140 })).toBeNull();
  });
});

describe("filters", () => {
  it("falls back to defaults on bad input instead of throwing", () => {
    const f = parseFilters({
      sort: "bogus",
      minDiscount: "200",
      page: "-3",
      radius: "33",
      how: "online",
      type: "SERVICE",
      q: "  bike ",
    });
    expect(f).toMatchObject({ how: "online", type: "SERVICE", q: "bike" });
    expect(f.sort).toBeUndefined();
    expect(f.minDiscount).toBeUndefined();
    expect(f.page).toBeUndefined();
    expect(f.radius).toBeUndefined();
    expect(parseFilters({ radius: "25" }).radius).toBe(25);
  });
});

describe("near scope", () => {
  let local: string, far: string, online: string, cityOnly: string;
  beforeAll(async () => {
    const a = await makeChannel({ where: { city: "Austin", region: "TX", lat: 30.27, lng: -97.74 } });
    const d = await makeChannel({ where: { city: "Dallas", region: "TX", lat: 32.78, lng: -96.8 } });
    const o = await makeChannel({ where: null });
    // Address we couldn't geocode: still matched by city name.
    const noGeo = await db().address.create({ data: { city: "austin", region: "TX", countryCode: "US" } });
    const g = await db().channel.create({
      data: { ownerId: (await createUser()).id, handle: `ch_nogeo_${seq++}`, name: "No geo", addressId: noGeo.id },
    });
    local = (await makeDeal(a.channel.id, a.owner.id)).id;
    far = (await makeDeal(d.channel.id, d.owner.id)).id;
    online = (
      await makeDeal(o.channel.id, o.owner.id, {
        redemptionMethod: "EXTERNAL_LINK",
        externalUrl: "https://example.com/x",
      })
    ).id;
    cityOnly = (await makeDeal(g.id, g.ownerId)).id;
  });

  it("includes online deals and local deals in the radius, excludes far local deals", async () => {
    const page = await listDeals({}, { area: { center: AUSTIN, radiusMiles: 50, city: "Austin", region: "TX" } });
    const ids = page.items.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining([local, online, cityOnly]));
    expect(ids).not.toContain(far);
    const austin = page.items.find((i) => i.id === local);
    expect(austin?.distanceMiles).toBeLessThan(2);
  });

  it("everywhere scope includes everything", async () => {
    const page = await listDeals({}, { area: null });
    expect(page.items.map((i) => i.id)).toEqual(expect.arrayContaining([local, far, online]));
  });

  it("nearbyDeals widens the radius until it finds enough, closest first", async () => {
    const r = await nearbyDeals({ lat: 31.55, lng: -97.15 }, { min: 2 }); // Waco: ~100 mi from both
    expect(r.radiusMiles).toBe(100);
    expect(r.items.map((i) => i.id)).toEqual(expect.arrayContaining([local, far]));
    expect(r.items.every((i) => !i.isOnline)).toBe(true);
    const d = r.items.map((i) => i.distanceMiles ?? 0);
    expect([...d].sort((x, y) => x - y)).toEqual(d);
  });

  it("filters by how=local / how=online and category (with children)", async () => {
    expect((await listDeals({ how: "online" }, { area: null })).items.map((i) => i.id)).toEqual([online]);
    expect((await listDeals({ how: "local" }, { area: null })).items.map((i) => i.id)).not.toContain(online);
    expect((await listDeals({ category: "electronics-t" }, { area: null })).total).toBeGreaterThanOrEqual(4);
    expect((await listDeals({ category: "does-not-exist" }, { area: null })).total).toBe(0);
  });
});

describe("visibility", () => {
  it("hides drafts, hidden, removed, future and suspended-channel deals; keeps expired on the detail page only", async () => {
    const { owner, channel } = await makeChannel();
    const draft = await makeDeal(channel.id, owner.id, { status: "DRAFT" });
    const hidden = await makeDeal(channel.id, owner.id, { isHiddenPendingReview: true });
    const removed = await makeDeal(channel.id, owner.id, { deletedAt: new Date() });
    const future = await makeDeal(channel.id, owner.id, { startsAt: new Date(Date.now() + 86_400_000) });
    const expired = await makeDeal(channel.id, owner.id, { expiresAt: new Date(Date.now() - 1000) });
    const all = (await listDeals({}, { area: null })).items.map((i) => i.id);
    for (const d of [draft, hidden, removed, future, expired]) expect(all).not.toContain(d.id);
    for (const d of [draft, hidden, removed, future]) expect(await getPublicDeal(d.shortId)).toBeNull();
    expect(await getPublicDeal(expired.shortId)).toMatchObject({ expired: true });

    const s = await makeChannel();
    const live = await makeDeal(s.channel.id, s.owner.id);
    await db().channel.update({ where: { id: s.channel.id }, data: { status: "SUSPENDED" } });
    expect(await getPublicDeal(live.shortId)).toBeNull();
  });

  it("never exposes a private channel's street address, and blurs its coordinates", async () => {
    const { owner, channel } = await makeChannel({
      where: { city: "Austin", region: "TX", lat: 30.123456, lng: -97.654321, line1: "12 Home St" },
      showAddress: false,
    });
    const deal = await makeDeal(channel.id, owner.id, { redemptionMethod: "CONTACT_SELLER" });
    const detail = await getPublicDeal(deal.shortId);
    expect(detail?.address).toMatchObject({ city: "Austin", line1: null, postalCode: null });
    expect(JSON.stringify(detail)).not.toContain("Home St");
    expect(detail?.coords).toEqual({ lat: 30.12, lng: -97.65 });

    await db().channel.update({ where: { id: channel.id }, data: { showAddress: true } });
    expect((await getPublicDeal(deal.shortId))?.address?.line1).toBe("12 Home St");
  });
});

describe("search", () => {
  it("matches words, typos and seller names; ranks title matches first", async () => {
    const { owner, channel } = await makeChannel();
    await db().channel.update({ where: { id: channel.id }, data: { name: "Gadget Garage" } });
    const vac = await makeDeal(channel.id, owner.id, {
      title: "Robot vacuum cleaner half price",
      description: "Great vacuum",
    });
    const other = await makeDeal(channel.id, owner.id, { title: "Desk lamp", description: "Bright" });
    expect(await searchDealIds("vacuum")).toContain(vac.id);
    expect(await searchDealIds("vaccum")).toContain(vac.id); // typo
    expect(await searchDealIds("gadget garage")).toEqual(expect.arrayContaining([vac.id, other.id]));
    expect(await searchDealIds("zzqx nothing")).toEqual([]);
    // SQL metacharacters are data, not syntax.
    await expect(searchDealIds(`'); DROP TABLE "Deal"; --`)).resolves.toBeInstanceOf(Array);
    const page = await listDeals({ q: "vacuum" }, { area: null });
    expect(page.sort).toBe("relevance");
    expect(page.items[0]?.id).toBe(vac.id);
  });

  it("matches categories, brands and typos, and ranks local deals near a place named in the query", async () => {
    await loadCities(db(), fixtureRows(), false);
    const austin = await makeChannel({ where: AUSTIN });
    const roundRock = await makeChannel({ where: { city: "Round Rock", region: "TX", lat: 30.5083, lng: -97.6789 } });
    const dallas = await makeChannel({ where: { city: "Dallas", region: "TX", lat: 32.7831, lng: -96.8067 } });
    const near = await makeDeal(austin.channel.id, austin.owner.id, {
      title: "Wood-fired pizza two for one",
      description: "Any large pie",
    });
    const mid = await makeDeal(roundRock.channel.id, roundRock.owner.id, {
      title: "Family pizza night deal",
      description: "Two pizzas and a salad",
    });
    const far = await makeDeal(dallas.channel.id, dallas.owner.id, {
      title: "Pizza by the slice $2",
      description: "Lunch only",
    });
    const brand = await makeDeal(dallas.channel.id, dallas.owner.id, {
      title: "Wireless earbuds sale",
      itemName: "Sennheiser Momentum",
      description: "Noise cancelling",
    });
    const ended = await makeDeal(austin.channel.id, austin.owner.id, {
      title: "Pizza oven clearance",
      expiresAt: new Date(Date.now() - 60_000),
    });

    // Brand and category words match; a misspelt brand still does.
    expect(await searchDealIds("sennheiser")).toContain(brand.id);
    expect(await searchDealIds("senheiser")).toContain(brand.id);
    expect(await searchDealIds("phones")).toEqual(expect.arrayContaining([near.id, brand.id])); // category "phones-t"

    // "pizza in austin": Austin first, then Round Rock (nearby), then Dallas; never the ended deal.
    const place = await resolveQueryPlace("pizza in austin");
    expect(place).toMatchObject({ text: "pizza", center: { city: "Austin", region: "TX", label: "Austin, TX" } });
    const plan = await planSearch("pizza in austin", null);
    expect(plan.ids.filter((id) => [near.id, mid.id, far.id].includes(id))).toEqual([near.id, mid.id, far.id]);
    expect(plan.ids).not.toContain(ended.id);
    expect(plan.area).toMatchObject({ city: "Austin", radiusMiles: 100 });
    expect(plan.place).toEqual({ label: "Austin, TX", kind: "city" });
    // ZIP codes and "city state" work too; small words are not mistaken for places.
    expect((await resolveQueryPlace("pizza 78701")).center?.city).toBe("Austin");
    expect((await resolveQueryPlace("pizza dallas tx")).center?.label).toBe("Dallas, TX");
    expect(await resolveQueryPlace("iphone case")).toMatchObject({ text: "iphone case", center: null, region: null });
    expect((await resolveQueryPlace("deals in texas")).region).toEqual({ code: "TX", label: "Texas" });

    // The listing uses the place: Dallas is outside 100 mi of Austin, so its local deal is left out.
    const page = await listDeals({ q: "pizza in austin" }, { area: null });
    expect(page.searchPlace).toEqual({ label: "Austin, TX", kind: "city" });
    expect(page.items.map((d) => d.id)).toEqual([near.id, mid.id]);
    const everywhere = await listDeals({ q: "pizza in austin", scope: "everywhere" }, { area: null });
    expect(everywhere.items.map((d) => d.id)).toEqual([near.id, mid.id, far.id]);
  });

  it("paginates with stable totals", async () => {
    const { owner, channel } = await makeChannel();
    for (let i = 0; i < PAGE_SIZE + 3; i++) await makeDeal(channel.id, owner.id, { title: `Paged item ${i}` });
    const p1 = await listDeals({ q: "paged item", sort: "newest" }, { area: null });
    const p2 = await listDeals({ q: "paged item", sort: "newest", page: 2 }, { area: null });
    expect(p1.total).toBe(PAGE_SIZE + 3);
    expect(p1.items).toHaveLength(PAGE_SIZE);
    expect(p2.items).toHaveLength(3);
    expect(new Set([...p1.items, ...p2.items].map((i) => i.id)).size).toBe(PAGE_SIZE + 3);
  });
});

describe("engagement", () => {
  it("saving is idempotent and keeps saveCount exact", async () => {
    const { owner, channel } = await makeChannel();
    const deal = await makeDeal(channel.id, owner.id);
    await setSaved(ctx.userId, deal.id, true);
    await setSaved(ctx.userId, deal.id, true);
    expect((await db().deal.findUniqueOrThrow({ where: { id: deal.id } })).saveCount).toBe(1);
    await Promise.all([setSaved(ctx.userId, deal.id, false), setSaved(ctx.userId, deal.id, false)]);
    expect((await db().deal.findUniqueOrThrow({ where: { id: deal.id } })).saveCount).toBe(0);
    const draft = await makeDeal(channel.id, owner.id, { status: "DRAFT" });
    await expect(setSaved(ctx.userId, draft.id, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("records a view once per day, adds history, ignores bots and the seller's own views", async () => {
    const { owner, channel } = await makeChannel();
    const deal = await makeDeal(channel.id, owner.id);
    await recordDealView(deal, ctx.userId, "deal", headerBag);
    await recordDealView(deal, ctx.userId, "deal", headerBag);
    await recordDealView(
      deal,
      null,
      "deal",
      new Headers({ "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" }),
    );
    await recordDealView(deal, owner.id, "deal", headerBag);
    expect((await db().deal.findUniqueOrThrow({ where: { id: deal.id } })).viewCount).toBe(1);
    expect(await db().dealViewHistory.count({ where: { dealId: deal.id } })).toBe(1);
  });

  it("reveals contact details only for public deals with contact info", async () => {
    const withPhone = await makeChannel({ phone: "+15125550100" });
    const deal = await makeDeal(withPhone.channel.id, withPhone.owner.id, { redemptionMethod: "CONTACT_SELLER" });
    expect(await revealContact(deal.id, null)).toMatchObject({ phone: "+15125550100" });
    expect(await db().analyticsEvent.count({ where: { dealId: deal.id, type: "CONTACT_CLICK" } })).toBe(1);
    const none = await makeChannel();
    const d2 = await makeDeal(none.channel.id, none.owner.id);
    await expect(revealContact(d2.id, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("analytics", () => {
  beforeEach(() => vi.useRealTimers());

  it("visitor ids are stable per day, differ across days and never contain the IP", () => {
    const day1 = new Date("2026-11-19T10:00:00Z");
    const a = visitorIdFor({ ip: "203.0.113.9", userAgent: "UA" }, day1);
    expect(visitorIdFor({ ip: "203.0.113.9", userAgent: "UA" }, new Date("2026-11-19T23:00:00Z"))).toBe(a);
    expect(visitorIdFor({ ip: "203.0.113.9", userAgent: "UA" }, new Date("2026-11-20T01:00:00Z"))).not.toBe(a);
    expect(a).not.toContain("203");
    expect(visitorIdFor({ userId: "u1", ip: "1.1.1.1", userAgent: null })).toBe(
      visitorIdFor({ userId: "u1", ip: "2.2.2.2", userAgent: "x" }),
    );
  });

  it("dedupes repeat views and bumps counters once", async () => {
    const { owner, channel } = await makeChannel();
    const deal = await makeDeal(channel.id, owner.id);
    const e = { type: "VIEW" as const, dealId: deal.id, channelId: channel.id, visitorId: "a_test" };
    expect(await recordEvents([e, e])).toBe(1);
    expect(await recordEvents([e])).toBe(0);
    expect((await db().deal.findUniqueOrThrow({ where: { id: deal.id } })).viewCount).toBe(1);
    await recordEvents([{ ...e, type: "OUTBOUND_CLICK" }]);
    expect((await db().deal.findUniqueOrThrow({ where: { id: deal.id } })).clickCount).toBe(1);
    expect(dedupeKeyFor("SAVE", deal.id, "a", null)).toBeNull();
  });

  it("trending favours engagement and freshness", async () => {
    const { owner, channel } = await makeChannel();
    const hot = await makeDeal(channel.id, owner.id, { publishedAt: new Date(Date.now() - 3_600_000) });
    const cold = await makeDeal(channel.id, owner.id, { publishedAt: new Date(Date.now() - 3_600_000) });
    const old = await makeDeal(channel.id, owner.id, { publishedAt: new Date(Date.now() - 60 * 3_600_000) });
    for (let i = 0; i < 5; i++)
      await recordEvents([{ type: "VIEW", dealId: hot.id, channelId: channel.id, visitorId: `v${i}` }]);
    for (let i = 0; i < 5; i++)
      await recordEvents([{ type: "VIEW", dealId: old.id, channelId: channel.id, visitorId: `v${i}` }]);
    await recomputeTrending();
    const score = async (id: string) => (await db().deal.findUniqueOrThrow({ where: { id } })).trendingScore;
    expect(await score(hot.id)).toBeGreaterThan(await score(cold.id));
    expect(await score(hot.id)).toBeGreaterThan(await score(old.id));
  });
});

describe("cards", () => {
  it("serializes to plain JSON with online deals carrying no location", async () => {
    const o = await makeChannel({ where: { city: "Austin", region: "TX", lat: 30.27, lng: -97.74 } });
    const deal = await makeDeal(o.channel.id, o.owner.id, {
      redemptionMethod: "AFFILIATE_LINK",
      affiliateUrl: "https://example.com/a",
      originalPrice: "100",
      dealPrice: "60",
      discountPercent: "40",
      offerKind: "PRICE_DROP",
    });
    const { cardSelect } = await import("@/server/modules/deals/queries");
    const card = toCard(await db().deal.findUniqueOrThrow({ where: { id: deal.id }, select: cardSelect }), AUSTIN);
    expect(card).toMatchObject({
      isOnline: true,
      location: null,
      coords: null,
      dealPrice: "60",
      discountPercent: 40,
      href: `/deals/deal-${deal.shortId}`,
    });
    expect(() => JSON.parse(JSON.stringify(card))).not.toThrow();
  });
});
