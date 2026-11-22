import "server-only";
import { createHmac } from "node:crypto";
import { isbot } from "isbot";
import type { AnalyticsEventType } from "@/generated/prisma/enums";
import { db } from "@/server/db/client";
import { serverEnv } from "@/server/env";

/**
 * Privacy-conscious analytics capture (docs/ARCHITECTURE.md § Analytics).
 * - visitorId: signed-in → keyed hash of the user id; anonymous → keyed hash of
 *   (IP + user agent) with a salt that rotates daily. Raw IPs are never stored.
 * - Bots are dropped. Repeat events are deduplicated by a unique dedupeKey.
 * - Sellers viewing their own deals aren't counted.
 */
const secret = () => serverEnv().ANALYTICS_HMAC_SECRET ?? serverEnv().BETTER_AUTH_SECRET;
const hmac = (key: string, data: string) => createHmac("sha256", key).update(data).digest("base64url").slice(0, 22);
export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
const utcHour = (d = new Date()) => d.toISOString().slice(0, 13);

export function visitorIdFor(input: { userId?: string | null; ip: string; userAgent: string | null }, now = new Date()): string {
  if (input.userId) return `u_${hmac(secret(), `user:${input.userId}`)}`;
  const dailySalt = hmac(secret(), `salt:${utcDay(now)}`);
  return `a_${hmac(dailySalt, `${input.ip}|${input.userAgent ?? ""}`)}`;
}

export function isBotRequest(userAgent: string | null): boolean {
  return !userAgent || isbot(userAgent);
}

export function deviceClass(ua: string | null): "mobile" | "tablet" | "desktop" {
  if (!ua) return "desktop";
  if (/iPad|Tablet/.test(ua)) return "tablet";
  return /Mobi|iPhone|Android.+Mobile/.test(ua) ? "mobile" : "desktop";
}

/** Dedupe windows per event type (null = never deduped). */
export function dedupeKeyFor(type: AnalyticsEventType, dealId: string | null, visitorId: string, surface: string | null, now = new Date()): string | null {
  const d = dealId ?? "-";
  switch (type) {
    case "VIEW":
      return `VIEW:${d}:${visitorId}:${utcDay(now)}`;
    case "CHANNEL_VIEW":
      return `CVIEW:${surface ?? "-"}:${visitorId}:${utcDay(now)}`;
    case "IMPRESSION":
      return `IMP:${d}:${visitorId}:${surface ?? "-"}:${utcDay(now)}`;
    case "OUTBOUND_CLICK":
    case "AFFILIATE_CLICK":
    case "CONTACT_CLICK":
    case "DIRECTIONS_CLICK":
    case "COUPON_COPY":
    case "SHARE":
      return `${type}:${d}:${visitorId}:${utcHour(now)}`;
    default:
      return null;
  }
}

const COUNTS_AS_CLICK = new Set<AnalyticsEventType>(["OUTBOUND_CLICK", "AFFILIATE_CLICK", "CONTACT_CLICK", "DIRECTIONS_CLICK", "COUPON_COPY"]);

export type EventInput = {
  type: AnalyticsEventType;
  dealId?: string | null;
  channelId?: string | null;
  userId?: string | null;
  visitorId: string;
  surface?: string | null;
  position?: number | null;
  referrerHost?: string | null;
  countryCode?: string | null;
  region?: string | null;
  deviceClass?: string | null;
};

/** Insert events (skipping duplicates) and bump denormalized counters for the ones that counted. */
export async function recordEvents(events: EventInput[], now = new Date()): Promise<number> {
  if (events.length === 0) return 0;
  let inserted = 0;
  for (const e of events) {
    const dedupeKey = dedupeKeyFor(e.type, e.dealId ?? null, e.visitorId, e.surface ?? null, now);
    const { count } = await db.analyticsEvent.createMany({
      data: [
        {
          type: e.type,
          dealId: e.dealId ?? null,
          channelId: e.channelId ?? null,
          userId: e.userId ?? null,
          visitorId: e.visitorId,
          surface: e.surface?.slice(0, 40) ?? null,
          position: e.position ?? null,
          referrerHost: e.referrerHost?.slice(0, 120) ?? null,
          countryCode: e.countryCode?.slice(0, 2) ?? null,
          region: e.region?.slice(0, 40) ?? null,
          deviceClass: e.deviceClass ?? null,
          dedupeKey,
          createdAt: now,
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0 || !e.dealId) continue;
    inserted += count;
    if (e.type === "VIEW") await db.deal.update({ where: { id: e.dealId }, data: { viewCount: { increment: 1 } } });
    else if (COUNTS_AS_CLICK.has(e.type)) await db.deal.update({ where: { id: e.dealId }, data: { clickCount: { increment: 1 } } });
  }
  return inserted;
}

/** Request context for events, from headers. Returns null for bots. */
export function requestContext(h: Headers, userId: string | null, ip: string) {
  const ua = h.get("user-agent");
  if (isBotRequest(ua)) return null;
  let referrerHost: string | null = null;
  try {
    const ref = h.get("referer");
    referrerHost = ref ? new URL(ref).hostname : null;
  } catch {
    referrerHost = null;
  }
  return {
    userId,
    visitorId: visitorIdFor({ userId, ip, userAgent: ua }),
    referrerHost,
    countryCode: h.get("x-vercel-ip-country"),
    region: h.get("x-vercel-ip-country-region"),
    deviceClass: deviceClass(ua),
  };
}

/** True when the viewer owns the deal's channel (their own traffic isn't counted). */
export async function isOwnDeal(userId: string | null, channelId: string): Promise<boolean> {
  if (!userId) return false;
  return (await db.channel.count({ where: { id: channelId, ownerId: userId } })) > 0;
}

/** Channel page view (deduped per visitor per day). Never throws. */
export async function recordChannelView(channelId: string, userId: string | null, h: Headers) {
  try {
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "0.0.0.0";
    const ctx = requestContext(h, userId, ip);
    if (!ctx) return;
    if (userId && (await db.channel.count({ where: { id: channelId, ownerId: userId } }))) return;
    await recordEvents([{ ...ctx, type: "CHANNEL_VIEW", channelId, surface: channelId }]);
  } catch (e) {
    console.error("[analytics] channel view", e);
  }
}
