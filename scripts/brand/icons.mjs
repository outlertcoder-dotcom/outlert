#!/usr/bin/env node
/**
 * Regenerates the app icons from the brand mark (same drawing as <LogoMark> in src/components/layout/logo.tsx).
 * Run after changing the mark or brand colours: `node scripts/brand/icons.mjs`
 * Writes: public/icon-192.png, public/icon-512.png, public/icon-maskable-512.png, src/app/apple-icon.png,
 * src/app/favicon.ico (16/32/48 PNG-in-ICO).
 */
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const BRAND = "#0f766e";
const ON_BRAND = "#ffffff";
const DOT = "#ff4d6d"; // brighter than the UI deal red so it reads on teal at 16 px

/** The mark on a 32-unit grid; `pad` shrinks it inside a full-bleed tile (maskable safe zone). */
function svg(size, { rounded = true, pad = 0 } = {}) {
  const s = (32 - pad * 2) / 32;
  const t = `translate(${pad} ${pad}) scale(${s})`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${rounded ? 9 : 0}" fill="${BRAND}"/>
  <g transform="${t}">
    <circle cx="15.5" cy="16.5" r="8" fill="none" stroke="${ON_BRAND}" stroke-width="4"/>
    <circle cx="23.2" cy="8.8" r="3.6" fill="${DOT}" stroke="${BRAND}" stroke-width="1.6"/>
  </g>
</svg>`);
}

const png = (size, opts) => sharp(svg(size, opts)).png().toBuffer();

/** ICO container holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

async function main() {
  writeFileSync("public/icon-192.png", await png(192));
  writeFileSync("public/icon-512.png", await png(512));
  // Maskable: full-bleed square, mark inside the 80% safe zone.
  writeFileSync("public/icon-maskable-512.png", await png(512, { rounded: false, pad: 4 }));
  // Apple adds its own rounding: full-bleed square.
  writeFileSync("src/app/apple-icon.png", await png(180, { rounded: false, pad: 2 }));
  const sizes = [16, 32, 48];
  writeFileSync("src/app/favicon.ico", ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(size) })))));
  console.info("icons written");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
