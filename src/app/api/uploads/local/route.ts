import { connection, NextResponse } from "next/server";
import { jsonError } from "@/server/api";
import { storageDriver, verifyLocalUpload, writeLocalIncoming } from "@/server/storage";

/**
 * PUT /api/uploads/local?key&type&len&exp&sig — the local-disk stand-in for an
 * R2 presigned PUT (dev/preview only). Same guarantees: signed, expiring,
 * type- and size-locked, single write.
 */
export async function PUT(request: Request) {
  await connection();
  try {
    if (storageDriver() !== "local") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const len = Number(request.headers.get("content-length"));
    const key = verifyLocalUpload(new URL(request.url).searchParams, request.headers.get("content-type"), len);
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.length !== len) return NextResponse.json({ error: "VALIDATION" }, { status: 422 });
    await writeLocalIncoming(key, body);
    return new NextResponse(null, { status: 200 });
  } catch (e) {
    return jsonError(e, "api/uploads/local");
  }
}
