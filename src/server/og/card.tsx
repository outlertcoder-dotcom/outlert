import "server-only";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { readPublic } from "@/server/storage";

export const OG_SIZE = { width: 1200, height: 630 };

/** Loads a stored WebP variant as a JPEG data URI (the OG renderer can't decode WebP). */
export async function imageDataUri(key: string | null | undefined, width: number, height: number): Promise<string | null> {
  if (!key) return null;
  try {
    const bytes = await readPublic(key);
    const jpg = await sharp(bytes).resize(width, height, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
    return `data:image/jpeg;base64,${jpg.toString("base64")}`;
  } catch {
    return null;
  }
}

const BRAND = "#0f766e";

/** Share card: optional photo on the left, the essentials on the right, Outlert wordmark. */
export function shareCard(o: { eyebrow: string; title: string; price?: string | null; was?: string | null; badge?: string | null; meta: string; photo?: string | null; round?: boolean }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f7f9fc", fontFamily: "sans-serif" }}>
        {o.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={o.photo} alt="" width={o.round ? 360 : 540} height={o.round ? 360 : 630} style={o.round ? { borderRadius: 999, margin: "135px 0 0 80px", objectFit: "cover" } : { objectFit: "cover" }} />
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: "64px 64px 56px 64px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", fontSize: 28, color: "#5b6476" }}>{o.eyebrow}</div>
            <div style={{ display: "flex", fontSize: o.title.length > 60 ? 48 : 58, fontWeight: 700, color: "#0f172a", lineHeight: 1.1 }}>{o.title.slice(0, 110)}</div>
            {o.price || o.badge ? (
              <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 8 }}>
                {o.price ? <div style={{ display: "flex", fontSize: 56, fontWeight: 800, color: "#0f172a" }}>{o.price}</div> : null}
                {o.was ? <div style={{ display: "flex", fontSize: 34, color: "#8a94a6", textDecoration: "line-through" }}>{o.was}</div> : null}
                {o.badge ? <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: "white", background: "#cc0c39", borderRadius: 12, padding: "6px 16px" }}>{o.badge}</div> : null}
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", fontSize: 26, color: "#5b6476", maxWidth: 520 }}>{o.meta.slice(0, 70)}</div>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: BRAND }}>Outlert</div>
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } },
  );
}
