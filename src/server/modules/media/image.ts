import "server-only";
import sharp from "sharp";
import type { AssetPurpose } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";

/** Detect the real type from the first bytes. The browser-declared type is never trusted. */
export function sniffImageType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | "image/avif" | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "image/avif";
  return null;
}

type Variant = { name: "thumb" | "card" | "full"; width: number; height?: number; fit: "cover" | "inside" };
export type ImageSpec = { minWidth: number; minHeight: number; variants: Variant[] };

/** Output sizes per purpose. Everything is re-encoded to WebP with metadata (EXIF/GPS) removed. */
export const IMAGE_SPECS: Record<Exclude<AssetPurpose, "VERIFICATION_DOC">, ImageSpec> = {
  CHANNEL_AVATAR: {
    minWidth: 128,
    minHeight: 128,
    variants: [
      { name: "thumb", width: 96, height: 96, fit: "cover" },
      { name: "card", width: 256, height: 256, fit: "cover" },
      { name: "full", width: 512, height: 512, fit: "cover" },
    ],
  },
  USER_AVATAR: {
    minWidth: 128,
    minHeight: 128,
    variants: [
      { name: "thumb", width: 96, height: 96, fit: "cover" },
      { name: "card", width: 256, height: 256, fit: "cover" },
      { name: "full", width: 512, height: 512, fit: "cover" },
    ],
  },
  // 4:1 banner. Phones crop the sides; keep important content centred.
  CHANNEL_COVER: {
    minWidth: 1024,
    minHeight: 256,
    variants: [
      { name: "card", width: 1024, height: 256, fit: "cover" },
      { name: "full", width: 2048, height: 512, fit: "cover" },
    ],
  },
  DEAL_IMAGE: {
    minWidth: 400,
    minHeight: 300,
    variants: [
      { name: "thumb", width: 320, height: 240, fit: "cover" },
      { name: "card", width: 640, height: 480, fit: "cover" },
      { name: "full", width: 1600, fit: "inside" },
    ],
  },
};

export type ProcessedImage = { width: number; height: number; variants: { name: Variant["name"]; bytes: Uint8Array; width: number; height: number }[] };

export async function processImage(purpose: keyof typeof IMAGE_SPECS, input: Uint8Array): Promise<ProcessedImage> {
  if (!sniffImageType(input)) throw new AppError("UNSUPPORTED_MEDIA", "That file isn't a JPG, PNG or WebP image.");
  const spec = IMAGE_SPECS[purpose];
  // Pixel cap defends against decompression bombs; failOn "error" rejects corrupt files.
  const base = sharp(input, { limitInputPixels: 40_000_000, failOn: "error", animated: false }).rotate();
  let meta: Awaited<ReturnType<typeof base.metadata>>;
  try {
    meta = await base.metadata();
  } catch {
    throw new AppError("UNSUPPORTED_MEDIA", "We couldn't read that image. Try another file.");
  }
  // EXIF orientation 5–8 means width/height are swapped after rotate().
  const swap = (meta.orientation ?? 1) >= 5;
  const width = (swap ? meta.height : meta.width) ?? 0;
  const height = (swap ? meta.width : meta.height) ?? 0;
  if (width < spec.minWidth || height < spec.minHeight) {
    throw new AppError("VALIDATION", `Use an image at least ${spec.minWidth}×${spec.minHeight} pixels (this one is ${width}×${height}).`);
  }
  const variants = await Promise.all(
    spec.variants.map(async (v) => {
      const { data, info } = await base
        .clone()
        .resize({ width: v.width, height: v.height, fit: v.fit, position: "attention", withoutEnlargement: v.fit === "inside" })
        .webp({ quality: v.name === "thumb" ? 74 : 82, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      return { name: v.name, bytes: new Uint8Array(data), width: info.width, height: info.height };
    }),
  );
  return { width, height, variants };
}
