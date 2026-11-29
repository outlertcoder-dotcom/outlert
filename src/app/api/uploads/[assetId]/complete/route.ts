import { connection, NextResponse } from "next/server";
import { jsonError } from "@/server/api";
import { requireUser } from "@/server/auth/guards";
import { assertSameOrigin } from "@/server/http";
import { completeUpload } from "@/server/modules/media/service";

/** POST /api/uploads/:assetId/complete → validates + processes the uploaded file. */
export async function POST(request: Request, ctx: RouteContext<"/api/uploads/[assetId]/complete">) {
  await connection();
  try {
    assertSameOrigin(request);
    const { actor } = await requireUser();
    const { assetId } = await ctx.params;
    return NextResponse.json(await completeUpload(actor, assetId), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e, "api/uploads/complete", { step: "complete" });
  }
}
