import { connection, NextResponse } from "next/server";
import { isAppError } from "@/lib/errors";
import { requireUser } from "@/server/auth/guards";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/http";
import { exportAccountData } from "@/server/modules/account/service";
import { enforceRateLimit } from "@/server/ratelimit";

/** GET /api/account/export — download a JSON copy of your personal data (5 per hour). */
export async function GET(request: Request) {
  await connection(); // per-request only, never prerendered
  try {
    const { actor } = await requireUser();
    await enforceRateLimit("account.export", actor.id);
    const data = await exportAccountData(actor.id);
    await writeAudit({
      actorId: actor.id,
      action: "user.export",
      entityType: "User",
      entityId: actor.id,
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="outlert-data-${date}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (isAppError(e)) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
    console.error("[api/account/export]", e);
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
