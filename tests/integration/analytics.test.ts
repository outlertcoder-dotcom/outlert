import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  cacheLife: () => undefined,
  cacheTag: () => undefined,
  revalidateTag: () => undefined,
  updateTag: () => undefined,
  refresh: () => undefined,
}));

import { parseRange, toDay } from "@/lib/analytics/range";
import { pruneRawEvents, rollupDay } from "@/server/modules/analytics/rollup";
import { channelDailyCsvRows, channelReport, platformReport } from "@/server/modules/analytics/reports";
import { createCategory, createChannel, createDeal, createUser, db, resetDatabase } from "./helpers";

const today = toDay(new Date());
const at = (h: number) => new Date(`${today}T${String(h).padStart(2, "0")}:00:00.000Z`);
let a: { channelId: string; dealId: string };
let b: { channelId: string; dealId: string };

async function setup(handle: string) {
  const owner = await createUser();
  const ch = await createChannel(owner.id, handle);
  const cat = await createCategory();
  const deal = await createDeal(ch.id, owner.id, cat.id, { status: "PUBLISHED", publishedAt: new Date() });
  return { channelId: ch.id, dealId: deal.id };
}

type Ev = { type: string; visitorId: string; surface?: string; deviceClass?: string; countryCode?: string };
async function events(t: { channelId: string; dealId: string }, list: Ev[]) {
  await db().analyticsEvent.createMany({
    data: list.map((e, i) => ({
      ...e,
      type: e.type as never,
      dealId: t.dealId,
      channelId: t.channelId,
      createdAt: at(Math.min(i % 12, Math.max(0, new Date().getUTCHours()))),
    })),
  });
}

beforeAll(async () => {
  await resetDatabase();
  a = await setup("analytics_a");
  b = await setup("analytics_b");
  await events(a, [
    { type: "IMPRESSION", visitorId: "v1", surface: "home" },
    { type: "IMPRESSION", visitorId: "v2", surface: "search" },
    { type: "VIEW", visitorId: "v1", deviceClass: "mobile", countryCode: "US" },
    { type: "VIEW", visitorId: "v1", deviceClass: "mobile", countryCode: "US" },
    { type: "VIEW", visitorId: "v2", deviceClass: "desktop", countryCode: "CA" },
    { type: "OUTBOUND_CLICK", visitorId: "v1" },
    { type: "SAVE", visitorId: "v2" },
  ]);
  await events(
    b,
    Array.from({ length: 9 }, (_, i) => ({ type: "VIEW", visitorId: `w${i}` })),
  );
  await rollupDay(today);
});

describe("analytics rollups", () => {
  it("rolls raw events into per-deal daily stats with unique viewers", async () => {
    const s = await db().dealDailyStat.findFirstOrThrow({ where: { dealId: a.dealId } });
    expect(s).toMatchObject({ impressions: 2, views: 3, uniqueViewers: 2, outboundClicks: 1, saves: 1 });
  });

  it("is idempotent: running the same day again doesn't double count", async () => {
    await rollupDay(today);
    const s = await db().dealDailyStat.findFirstOrThrow({ where: { dealId: a.dealId } });
    expect(s.views).toBe(3);
    const p = await db().platformDailyStat.findFirstOrThrow({ where: { date: new Date(`${today}T00:00:00Z`) } });
    expect(p.views).toBe(12);
  });

  it("a channel report only contains that channel's numbers", async () => {
    const r = await channelReport(a.channelId, parseRange({ range: "7d" }));
    expect(r.totals.views).toBe(3);
    expect(r.totals.clicks).toBe(1);
    expect(r.topDeals.map((d) => d.id)).toEqual([a.dealId]);
    expect(r.series).toHaveLength(7);
    const rb = await channelReport(b.channelId, parseRange({ range: "7d" }));
    expect(rb.totals.views).toBe(9);
    expect(rb.topDeals.map((d) => d.id)).toEqual([b.dealId]);
    const rows = await channelDailyCsvRows(a.channelId, parseRange({ range: "7d" }));
    expect(rows.every((row) => JSON.stringify(row).includes(b.dealId) === false)).toBe(true);
  });

  it("platform report adds every channel and breaks views down", async () => {
    const r = await platformReport(parseRange({ range: "7d" }));
    expect(r.totals.views).toBe(12);
    expect(r.topChannels[0]?.handle).toBe("analytics_b");
    expect(r.devices.find((d) => d.label === "mobile")?.n).toBe(2);
  });

  it("prunes raw events past retention but keeps rollups", async () => {
    await db().analyticsEvent.create({
      data: {
        type: "VIEW",
        visitorId: "old",
        dealId: a.dealId,
        channelId: a.channelId,
        createdAt: new Date(Date.now() - 100 * 86_400_000),
      },
    });
    const removed = await pruneRawEvents(90);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await db().analyticsEvent.count({ where: { visitorId: "old" } })).toBe(0);
    expect(await db().dealDailyStat.count({ where: { dealId: a.dealId } })).toBe(1);
  });
});
