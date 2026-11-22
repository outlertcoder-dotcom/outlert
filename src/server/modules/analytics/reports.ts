import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { eachDay, parseDay, previousRange, type DayRange } from "@/lib/analytics/range";
import { dealPathSegment } from "@/lib/slug";
import { db } from "@/server/db/client";
import { getSetting } from "@/server/modules/settings/service";

/*
 * Reporting reads rollups (DealDailyStat, ChannelDailyStat, PlatformDailyStat)
 * for totals and trends, and raw events only for breakdowns inside the raw
 * retention window. Every business query is scoped by channelId — callers must
 * pass the requester's own channel (enforced in the pages/route handlers).
 */

export type Metric = "impressions" | "views" | "uniqueViewers" | "outboundClicks" | "affiliateClicks" | "contactClicks" | "directionClicks" | "couponCopies" | "saves" | "shares";
const METRICS: Metric[] = ["impressions", "views", "uniqueViewers", "outboundClicks", "affiliateClicks", "contactClicks", "directionClicks", "couponCopies", "saves", "shares"];
export type Totals = Record<Metric, number> & { followersGained: number; followersLost: number; profileViews: number };
const emptyTotals = (): Totals => ({ ...(Object.fromEntries(METRICS.map((m) => [m, 0])) as Record<Metric, number>), followersGained: 0, followersLost: 0, profileViews: 0 });

/** "Clicks" everywhere = people leaving to act: website, affiliate, contact, directions, coupon. */
export const clicksOf = (t: Pick<Totals, "outboundClicks" | "affiliateClicks" | "contactClicks" | "directionClicks" | "couponCopies">) => t.outboundClicks + t.affiliateClicks + t.contactClicks + t.directionClicks + t.couponCopies;

type DayRow = { date: Date } & Record<Metric, number>;

async function dealDays(channelId: string, from: string, to: string) {
  return db.$queryRaw<DayRow[]>`
    SELECT s."date",
      sum(s."impressions")::int AS "impressions", sum(s."views")::int AS "views", sum(s."uniqueViewers")::int AS "uniqueViewers",
      sum(s."outboundClicks")::int AS "outboundClicks", sum(s."affiliateClicks")::int AS "affiliateClicks", sum(s."contactClicks")::int AS "contactClicks",
      sum(s."directionClicks")::int AS "directionClicks", sum(s."couponCopies")::int AS "couponCopies", sum(s."saves")::int AS "saves", sum(s."shares")::int AS "shares"
    FROM "DealDailyStat" s JOIN "Deal" d ON d.id = s."dealId"
    WHERE d."channelId" = ${channelId} AND s."date" BETWEEN ${parseDay(from)}::date AND ${parseDay(to)}::date
    GROUP BY s."date"`;
}

async function channelDays(channelId: string, from: string, to: string) {
  return db.channelDailyStat.findMany({ where: { channelId, date: { gte: parseDay(from), lte: parseDay(to) } }, select: { date: true, followersGained: true, followersLost: true, followerTotal: true, profileViews: true } });
}

function sumTotals(deals: DayRow[], channel: { followersGained: number; followersLost: number; profileViews: number }[]): Totals {
  const t = emptyTotals();
  for (const r of deals) for (const m of METRICS) t[m] += Number(r[m]);
  for (const c of channel) {
    t.followersGained += c.followersGained;
    t.followersLost += c.followersLost;
    t.profileViews += c.profileViews;
  }
  return t;
}

export type SeriesPoint = { date: string; current: Totals & { clicks: number; followerTotal: number | null }; previous: (Totals & { clicks: number }) | null };

export async function channelReport(channelId: string, range: DayRange) {
  const prev = previousRange(range);
  const [cur, prevRows, chCur, chPrev, followersNow, rawRetention] = await Promise.all([
    dealDays(channelId, range.from, range.to),
    dealDays(channelId, prev.from, prev.to),
    channelDays(channelId, range.from, range.to),
    channelDays(channelId, prev.from, prev.to),
    db.follow.count({ where: { channelId } }),
    getSetting<number>("analytics.rawRetentionDays"),
  ]);

  const key = (d: Date) => d.toISOString().slice(0, 10);
  const curBy = new Map(cur.map((r) => [key(r.date), r]));
  const prevBy = new Map(prevRows.map((r) => [key(r.date), r]));
  const chBy = new Map(chCur.map((r) => [key(r.date), r]));
  const chPrevBy = new Map(chPrev.map((r) => [key(r.date), r]));
  const curDays = eachDay(range.from, range.to);
  const prevDays = eachDay(prev.from, prev.to);

  const series: SeriesPoint[] = curDays.map((day, i) => {
    const t = sumTotals(curBy.has(day) ? [curBy.get(day)!] : [], chBy.has(day) ? [chBy.get(day)!] : []);
    const pd = prevDays[i];
    const p = pd ? sumTotals(prevBy.has(pd) ? [prevBy.get(pd)!] : [], chPrevBy.has(pd) ? [chPrevBy.get(pd)!] : []) : null;
    return { date: day, current: { ...t, clicks: clicksOf(t), followerTotal: chBy.get(day)?.followerTotal ?? null }, previous: p ? { ...p, clicks: clicksOf(p) } : null };
  });
  // Carry follower totals forward over days without activity.
  let last: number | null = null;
  for (const pt of series) {
    if (pt.current.followerTotal === null) pt.current.followerTotal = last;
    else last = pt.current.followerTotal;
  }

  const totals = sumTotals(cur, chCur);
  const previous = sumTotals(prevRows, chPrev);

  const fromDate = parseDay(range.from);
  const toDate = new Date(parseDay(range.to).getTime() + 86_400_000);
  const rawFrom = new Date(Math.max(fromDate.getTime(), Date.now() - rawRetention * 86_400_000));

  const [topDeals, surfaces, referrers, devices] = await Promise.all([
    db.$queryRaw<{ id: string; title: string; slug: string; shortId: string; status: string; impressions: number; views: number; clicks: number; saves: number }[]>`
      SELECT d.id, d.title, d.slug, d."shortId", d.status::text AS status,
        coalesce(sum(s."impressions"),0)::int AS impressions, coalesce(sum(s."views"),0)::int AS views,
        coalesce(sum(s."outboundClicks" + s."affiliateClicks" + s."contactClicks" + s."directionClicks" + s."couponCopies"),0)::int AS clicks,
        coalesce(sum(s."saves"),0)::int AS saves
      FROM "Deal" d JOIN "DealDailyStat" s ON s."dealId" = d.id AND s."date" BETWEEN ${fromDate}::date AND ${parseDay(range.to)}::date
      WHERE d."channelId" = ${channelId} AND d."deletedAt" IS NULL
      GROUP BY d.id ORDER BY views DESC, impressions DESC LIMIT 10`,
    breakdown(Prisma.sql`"channelId" = ${channelId}`, "surface", "IMPRESSION", rawFrom, toDate),
    breakdown(Prisma.sql`"channelId" = ${channelId}`, "referrerHost", "VIEW", rawFrom, toDate),
    breakdown(Prisma.sql`"channelId" = ${channelId}`, "deviceClass", "VIEW", rawFrom, toDate),
  ]);

  return {
    range,
    previousRange: prev,
    totals: { ...totals, clicks: clicksOf(totals) },
    previous: { ...previous, clicks: clicksOf(previous) },
    followersNow,
    series,
    topDeals: topDeals.map((d) => ({ ...d, href: `/deals/${dealPathSegment(d.slug, d.shortId)}` })),
    breakdowns: { surfaces: groupSurfaces(surfaces), referrers: groupReferrers(referrers), devices },
    breakdownsFrom: rawFrom.toISOString().slice(0, 10),
    breakdownsPartial: rawFrom.getTime() > fromDate.getTime(),
  };
}
export type ChannelReport = Awaited<ReturnType<typeof channelReport>>;

async function breakdown(scope: Prisma.Sql, column: "surface" | "referrerHost" | "deviceClass" | "countryCode" | "region", type: string, from: Date, to: Date) {
  const col = Prisma.raw(`"${column}"`);
  return db.$queryRaw<{ key: string | null; n: number }[]>`
    SELECT ${col} AS key, count(*)::int AS n FROM "AnalyticsEvent"
    WHERE ${scope} AND type = ${type}::"AnalyticsEventType" AND "createdAt" >= ${from} AND "createdAt" < ${to}
    GROUP BY ${col} ORDER BY n DESC LIMIT 25`;
}

const SURFACE_LABEL: [RegExp, string][] = [
  [/^home\.near/, "Home · Near you"],
  [/^home\.trending|^trending/, "Trending"],
  [/^home\.following/, "Home · Following"],
  [/^home\./, "Home · other rows"],
  [/^search/, "Search"],
  [/^category\./, "Category pages"],
  [/^deals/, "All deals"],
  [/^channel/, "Your channel page"],
  [/^deal\./, "Similar deals"],
  [/^(saved|history)/, "Saved & history"],
];
function groupSurfaces(rows: { key: string | null; n: number }[]) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const label = SURFACE_LABEL.find(([re]) => re.test(r.key ?? ""))?.[1] ?? "Other";
    m.set(label, (m.get(label) ?? 0) + r.n);
  }
  return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
}
function groupReferrers(rows: { key: string | null; n: number }[]) {
  const site = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://www.outlert.com").hostname.replace(/^www\./, "");
  const m = new Map<string, number>();
  for (const r of rows) {
    const h = (r.key ?? "").replace(/^www\./, "");
    const label = !h ? "Direct or app" : h === site || h === "localhost" ? "Outlert" : /google\./.test(h) ? "Google" : /(facebook|fb)\.com$/.test(h) ? "Facebook" : /instagram\.com$/.test(h) ? "Instagram" : /(t\.co|x\.com|twitter\.com)$/.test(h) ? "X" : /bing\.com$/.test(h) ? "Bing" : h;
    m.set(label, (m.get(label) ?? 0) + r.n);
  }
  return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, 8);
}

/* ---------------- Platform (owner / analytics staff) ---------------- */

type PlatformRow = { date: Date; newUsers: number; activeUsers: number; uniqueVisitors: number; newChannels: number; dealsPublished: number; impressions: number; views: number; outboundClicks: number; affiliateClicks: number; contactClicks: number; saves: number; shares: number; follows: number };
const PLATFORM_KEYS = ["newUsers", "activeUsers", "uniqueVisitors", "newChannels", "dealsPublished", "impressions", "views", "outboundClicks", "affiliateClicks", "contactClicks", "saves", "shares", "follows"] as const;
type PlatformKey = (typeof PLATFORM_KEYS)[number];

export async function platformReport(range: DayRange) {
  const prev = previousRange(range);
  const rows = (from: string, to: string) => db.platformDailyStat.findMany({ where: { date: { gte: parseDay(from), lte: parseDay(to) } }, orderBy: { date: "asc" } }) as Promise<PlatformRow[]>;
  const now = new Date();
  const [cur, prevRows, users, channels, activeDeals, expiredDeals, pendingDeals, rawRetention] = await Promise.all([
    rows(range.from, range.to),
    rows(prev.from, prev.to),
    db.user.count({ where: { deletedAt: null } }),
    db.channel.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    db.deal.count({ where: { deletedAt: null, status: "PUBLISHED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    db.deal.count({ where: { deletedAt: null, status: "EXPIRED" } }),
    db.deal.count({ where: { deletedAt: null, status: "PENDING_REVIEW" } }),
    getSetting<number>("analytics.rawRetentionDays"),
  ]);
  const sum = (rs: PlatformRow[]) => Object.fromEntries(PLATFORM_KEYS.map((k) => [k, rs.reduce((n, r) => n + r[k], 0)])) as Record<PlatformKey, number>;
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const curBy = new Map(cur.map((r) => [key(r.date), r]));
  const prevBy = new Map(prevRows.map((r) => [key(r.date), r]));
  const prevDays = eachDay(prev.from, prev.to);
  const zero = Object.fromEntries(PLATFORM_KEYS.map((k) => [k, 0])) as Record<PlatformKey, number>;
  const series = eachDay(range.from, range.to).map((day, i) => {
    const c = curBy.get(day);
    const p = prevDays[i] ? prevBy.get(prevDays[i]!) : undefined;
    const pick = (r?: PlatformRow) => (r ? (Object.fromEntries(PLATFORM_KEYS.map((k) => [k, r[k]])) as Record<PlatformKey, number>) : zero);
    return { date: day, current: pick(c), previous: pick(p) };
  });
  const totals = sum(cur);
  const previous = sum(prevRows);
  const avg = (rs: PlatformRow[], k: "activeUsers" | "uniqueVisitors") => (rs.length ? Math.round(rs.reduce((n, r) => n + r[k], 0) / rangeDays(range)) : 0);

  const fromDate = parseDay(range.from);
  const toDate = new Date(parseDay(range.to).getTime() + 86_400_000);
  const rawFrom = new Date(Math.max(fromDate.getTime(), Date.now() - rawRetention * 86_400_000));

  const [categories, topChannels, topDeals, countries, regions, devices] = await Promise.all([
    db.$queryRaw<{ name: string; slug: string; views: number; clicks: number }[]>`
      SELECT coalesce(p.name, c.name) AS name, coalesce(p.slug, c.slug) AS slug, sum(s."views")::int AS views,
        sum(s."outboundClicks" + s."affiliateClicks" + s."contactClicks" + s."directionClicks" + s."couponCopies")::int AS clicks
      FROM "DealDailyStat" s JOIN "Deal" d ON d.id = s."dealId" JOIN "Category" c ON c.id = d."categoryId" LEFT JOIN "Category" p ON p.id = c."parentId"
      WHERE s."date" BETWEEN ${fromDate}::date AND ${parseDay(range.to)}::date
      GROUP BY 1, 2 ORDER BY views DESC LIMIT 10`,
    db.$queryRaw<{ handle: string; name: string; views: number; clicks: number; followers: number }[]>`
      SELECT ch.handle, ch.name, sum(s."views")::int AS views,
        sum(s."outboundClicks" + s."affiliateClicks" + s."contactClicks" + s."directionClicks" + s."couponCopies")::int AS clicks, ch."followerCount" AS followers
      FROM "DealDailyStat" s JOIN "Deal" d ON d.id = s."dealId" JOIN "Channel" ch ON ch.id = d."channelId"
      WHERE s."date" BETWEEN ${fromDate}::date AND ${parseDay(range.to)}::date
      GROUP BY ch.id ORDER BY views DESC LIMIT 10`,
    db.$queryRaw<{ title: string; slug: string; shortId: string; handle: string; views: number; clicks: number; saves: number }[]>`
      SELECT d.title, d.slug, d."shortId", ch.handle, sum(s."views")::int AS views,
        sum(s."outboundClicks" + s."affiliateClicks" + s."contactClicks" + s."directionClicks" + s."couponCopies")::int AS clicks, sum(s."saves")::int AS saves
      FROM "DealDailyStat" s JOIN "Deal" d ON d.id = s."dealId" JOIN "Channel" ch ON ch.id = d."channelId"
      WHERE s."date" BETWEEN ${fromDate}::date AND ${parseDay(range.to)}::date
      GROUP BY d.id, ch.handle ORDER BY views DESC LIMIT 10`,
    breakdown(Prisma.sql`TRUE`, "countryCode", "VIEW", rawFrom, toDate),
    breakdown(Prisma.sql`"countryCode" = 'US'`, "region", "VIEW", rawFrom, toDate),
    breakdown(Prisma.sql`TRUE`, "deviceClass", "VIEW", rawFrom, toDate),
  ]);

  return {
    range,
    previousRange: prev,
    snapshot: { users, channels, activeDeals, expiredDeals, pendingDeals },
    totals: { ...totals, clicks: totals.outboundClicks + totals.affiliateClicks + totals.contactClicks, avgActiveUsers: avg(cur, "activeUsers"), avgVisitors: avg(cur, "uniqueVisitors") },
    previous: { ...previous, clicks: previous.outboundClicks + previous.affiliateClicks + previous.contactClicks, avgActiveUsers: avg(prevRows, "activeUsers"), avgVisitors: avg(prevRows, "uniqueVisitors") },
    series,
    categories,
    topChannels,
    topDeals: topDeals.map((d) => ({ ...d, href: `/deals/${dealPathSegment(d.slug, d.shortId)}` })),
    geo: { countries: countries.map((c) => ({ label: c.key ?? "Unknown", n: c.n })), regions: regions.map((r) => ({ label: r.key ?? "Unknown", n: r.n })) },
    devices: devices.map((d) => ({ label: d.key ?? "Unknown", n: d.n })),
    breakdownsFrom: rawFrom.toISOString().slice(0, 10),
    breakdownsPartial: rawFrom.getTime() > fromDate.getTime(),
  };
}
export type PlatformReport = Awaited<ReturnType<typeof platformReport>>;
const rangeDays = (r: DayRange) => r.days;

/* ---------------- CSV export rows ---------------- */

export async function channelDailyCsvRows(channelId: string, range: DayRange) {
  return db.$queryRaw<{ date: Date; title: string; shortId: string; impressions: number; views: number; uniqueViewers: number; outboundClicks: number; affiliateClicks: number; contactClicks: number; directionClicks: number; couponCopies: number; saves: number; shares: number }[]>`
    SELECT s."date", d.title, d."shortId", s."impressions", s."views", s."uniqueViewers", s."outboundClicks", s."affiliateClicks", s."contactClicks", s."directionClicks", s."couponCopies", s."saves", s."shares"
    FROM "DealDailyStat" s JOIN "Deal" d ON d.id = s."dealId"
    WHERE d."channelId" = ${channelId} AND s."date" BETWEEN ${parseDay(range.from)}::date AND ${parseDay(range.to)}::date
    ORDER BY s."date", d.title`;
}

export async function platformDailyCsvRows(range: DayRange) {
  return db.platformDailyStat.findMany({ where: { date: { gte: parseDay(range.from), lte: parseDay(range.to) } }, orderBy: { date: "asc" } });
}
