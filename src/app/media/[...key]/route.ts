import { readFile } from "node:fs/promises";
import { connection, NextResponse } from "next/server";
import { localPath, storageDriver } from "@/server/storage";

/** Serves processed images from the local dev driver. In production media comes from the R2 CDN domain. */
export async function GET(_request: Request, ctx: RouteContext<"/media/[...key]">) {
  await connection();
  if (storageDriver() !== "local") return new NextResponse(null, { status: 404 });
  const { key } = await ctx.params;
  const joined = key.join("/");
  if (!joined.endsWith(".webp")) return new NextResponse(null, { status: 404 });
  try {
    const bytes = await readFile(localPath(`public/${joined}`));
    return new NextResponse(bytes, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
