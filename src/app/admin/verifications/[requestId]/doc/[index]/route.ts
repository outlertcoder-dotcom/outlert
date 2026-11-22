import { connection, NextResponse } from "next/server";
import { jsonError } from "@/server/api";
import { requirePermission } from "@/server/auth/guards";
import { readDocument } from "@/server/modules/trust/verification";

/** GET a verification document for review. Staff with VERIFICATIONS_DECIDE only; never cached; audited. */
export async function GET(_req: Request, ctx: { params: Promise<{ requestId: string; index: string }> }) {
  await connection();
  try {
    const { actor } = await requirePermission("VERIFICATIONS_DECIDE");
    const { requestId, index } = await ctx.params;
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i > 9) return NextResponse.json({ message: "Not found" }, { status: 404 });
    const doc = await readDocument(actor, requestId, i);
    return new NextResponse(Buffer.from(doc.bytes), {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `inline; filename="${doc.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        // A PDF opened inline can't run scripts against our origin.
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (e) {
    return jsonError(e, "admin/verifications/doc");
  }
}
