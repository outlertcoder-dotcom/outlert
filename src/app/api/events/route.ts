import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { isAppError } from "@/lib/errors";
import { getViewer } from "@/server/auth/guards";
import { db } from "@/server/db/client";
import { publicDealWhere } from "@/server/db/filters";
import { assertSameOrigin, clientIp } from "@/server/http";
import { recordEvents, requestContext } from "@/server/modules/analytics/events";
import { enforceRateLimit } from "@/server/ratelimit";

/**
 * POST /api/events — batched client events (card impressions, shares, coupon copies).
 * Views and outbound clicks are recorded server-side and are NOT accepted here.
 */
const bodySchema = z.object({
  events: z
    .array(
      z.object({
        type: z.enum(["IMPRESSION", "SHARE", "COUPON_COPY"]),
        dealId: z.string().min(1).max(40),
        surface: z.string().regex(/^[a-z0-9._-]{1,40}$/).optional(),
        position: z.number().int().min(0).max(500).optional(),
      }),
    )
    .min(1)
    .max(50),
});

export async function POST(request: Request) {
  await connection();
  try {
    assertSameOrigin(request);
    const ip = clientIp(request);
    await enforceRateLimit("events.ingest", ip);
    const { events } = bodySchema.parse(await request.json());
    const viewer = await getViewer();
    const ctx = requestContext(request.headers, viewer?.id ?? null, ip);
    if (!ctx) return new NextResponse(null, { status: 204 }); // bots: accepted, ignored

    // Only public deals; skip the seller's own deals.
    const deals = await db.deal.findMany({
      where: { AND: [publicDealWhere(), { id: { in: [...new Set(events.map((e) => e.dealId))] } }] },
      select: { id: true, channelId: true, channel: { select: { ownerId: true } } },
    });
    const byId = new Map(deals.map((d) => [d.id, d]));
    const accepted = events.flatMap((e) => {
      const d = byId.get(e.dealId);
      if (!d || (viewer && d.channel.ownerId === viewer.id)) return [];
      return [{ ...ctx, type: e.type, dealId: d.id, channelId: d.channelId, surface: e.surface ?? null, position: e.position ?? null }];
    });
    await recordEvents(accepted);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({ error: "VALIDATION" }, { status: 422 });
    if (isAppError(e)) return NextResponse.json({ error: e.code }, { status: e.status });
    console.error("[api/events]", e);
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
