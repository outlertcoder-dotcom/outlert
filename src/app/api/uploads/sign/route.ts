import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/server/api";
import { requireUser } from "@/server/auth/guards";
import { assertSameOrigin } from "@/server/http";
import { createUpload } from "@/server/modules/media/service";
import { enforceRateLimit } from "@/server/ratelimit";
import { storageDriver } from "@/server/storage";

const schema = z.object({
  purpose: z.enum(["CHANNEL_AVATAR", "CHANNEL_COVER", "DEAL_IMAGE", "USER_AVATAR", "VERIFICATION_DOC"]),
  contentType: z.string().max(40),
  contentLength: z.number().int().positive().max(20 * 1024 * 1024),
});

/**
 * POST /api/uploads/sign → { assetId, upload: { url, method, headers }, expiresIn }
 * 503 SERVICE_UNAVAILABLE when file storage isn't configured for this deployment.
 */
export async function POST(request: Request) {
  await connection();
  let purpose: string | undefined;
  try {
    assertSameOrigin(request);
    storageDriver(); // fail fast (503) before touching the database
    const { actor } = await requireUser();
    await enforceRateLimit("upload.sign", actor.id);
    const input = schema.parse(await request.json());
    purpose = input.purpose;
    return NextResponse.json(await createUpload(actor, input), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e, "api/uploads/sign", { step: "sign", purpose });
  }
}
