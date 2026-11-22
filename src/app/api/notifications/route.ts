import { NextResponse } from "next/server";
import { z } from "zod";
import { isAppError } from "@/lib/errors";
import { requireUser } from "@/server/auth/guards";
import { listForUser, markAllRead, markRead, unreadCount } from "@/server/modules/notifications/service";
import { assertSameOrigin } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";

/**
 * GET  /api/notifications?limit=10&cursor=...&unread=1  -> { items, nextCursor, unread }
 * POST /api/notifications { action: "read", ids: [...] } | { action: "read-all" }
 * Used by the header bell (polling) and the inbox page. Auth required.
 */
function errorResponse(e: unknown) {
  if (isAppError(e)) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
  console.error("[api/notifications]", e);
  return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
}

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  cursor: z.string().max(64).optional(),
  unread: z.enum(["0", "1"]).optional(),
});

export async function GET(request: Request) {
  try {
    const { actor } = await requireUser();
    await enforceRateLimit("notifications.read", actor.id);
    const params = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const [page, unread] = await Promise.all([
      listForUser(actor.id, { limit: params.limit, cursor: params.cursor, unreadOnly: params.unread === "1" }),
      unreadCount(actor.id),
    ]);
    return NextResponse.json({ ...page, unread }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ error: "VALIDATION" }, { status: 422 });
    return errorResponse(e);
  }
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), ids: z.array(z.string().max(64)).min(1).max(50) }),
  z.object({ action: z.literal("read-all") }),
]);

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { actor } = await requireUser();
    await enforceRateLimit("notifications.read", actor.id);
    const body = bodySchema.parse(await request.json());
    const updated = body.action === "read" ? await markRead(actor.id, body.ids) : await markAllRead(actor.id);
    return NextResponse.json({ updated, unread: await unreadCount(actor.id) });
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return NextResponse.json({ error: "VALIDATION" }, { status: 422 });
    return errorResponse(e);
  }
}
