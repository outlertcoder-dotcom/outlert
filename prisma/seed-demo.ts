/**
 * DEMO data for local development and preview deployments ONLY.
 * Creates sample sellers in the fixture cities plus online stores, with ~70
 * deals (mix of local, online, affiliate, coupons, expiring soon, verified).
 *
 *   pnpm db:seed:demo            # (re)create demo data
 *   pnpm db:seed:demo --remove   # delete demo data
 *
 * Refuses to run when APP_ENV/VERCEL_ENV is "production". Every demo account
 * uses an @demo.outlert.test address (reserved TLD, can't receive mail or sign in).
 */
import "dotenv/config";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import ws from "ws";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import type { DealType, OfferKind, RedemptionMethod } from "../src/generated/prisma/enums";
import { hashPassword } from "better-auth/crypto";
import { createShortId, slugify } from "../src/lib/slug";
import { deriveKey, encryptWith } from "../src/lib/crypto-core";

const DEMO_DOMAIN = "@demo.outlert.test";
/** Local/preview only. Printed by the seeder; documented in DEPLOYMENT_GUIDE.md. */
const DEMO_MODERATOR_PASSWORD = "Outlert-demo-mod-2026";

function guard() {
  const env = process.env.APP_ENV ?? process.env.VERCEL_ENV ?? "development";
  if (env === "production") {
    console.error("✖ seed-demo refuses to run in production.");
    process.exit(1);
  }
}

function createClient() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    neonConfig.webSocketConstructor = ws;
    return new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

type Seller = {
  handle: string;
  name: string;
  kind: "INDIVIDUAL" | "BUSINESS";
  verified?: boolean;
  category: string;
  description: string;
  /** null = online-only store */
  where: { line1: string; city: string; region: string; zip: string; lat: number; lng: number } | null;
  website?: string;
  phone?: string;
};

const SELLERS: Seller[] = [
  {
    handle: "austin_bikeworks",
    name: "Austin Bikeworks",
    kind: "BUSINESS",
    verified: true,
    category: "cycling",
    description: "Family-run bike shop on South Congress. Tune-ups, e-bikes and weekend group rides.",
    where: { line1: "1500 S Congress Ave", city: "Austin", region: "TX", zip: "78704", lat: 30.2468, lng: -97.7507 },
    phone: "+15125550111",
  },
  {
    handle: "east_side_tacos",
    name: "East Side Tacos",
    kind: "BUSINESS",
    verified: true,
    category: "restaurants",
    description: "Breakfast tacos, al pastor and agua fresca since 2011.",
    where: { line1: "1001 E 6th St", city: "Austin", region: "TX", zip: "78701", lat: 30.2655, lng: -97.7316 },
    phone: "+15125550122",
  },
  {
    handle: "lonestar_phone_fix",
    name: "Lone Star Phone Fix",
    kind: "BUSINESS",
    category: "phones-tablets",
    description: "Same-day screen and battery repairs. Certified refurbished phones.",
    where: {
      line1: "9600 S I-35 Frontage Rd",
      city: "Austin",
      region: "TX",
      zip: "78745",
      lat: 30.1893,
      lng: -97.7851,
    },
    phone: "+15125550133",
  },
  {
    handle: "maria_home_cleaning",
    name: "Maria's Home Cleaning",
    kind: "INDIVIDUAL",
    category: "home-services",
    description: "Deep cleans, move-out cleans and weekly service across north Austin.",
    where: { line1: "", city: "Round Rock", region: "TX", zip: "78664", lat: 30.5083, lng: -97.6789 },
    phone: "+15125550144",
  },
  {
    handle: "cedar_park_fitness",
    name: "Cedar Park Fitness Lab",
    kind: "BUSINESS",
    category: "fitness",
    description: "Strength classes, open gym and personal training.",
    where: {
      line1: "1890 Ranch Shopping Ctr",
      city: "Cedar Park",
      region: "TX",
      zip: "78613",
      lat: 30.5052,
      lng: -97.8203,
    },
  },
  {
    handle: "alamo_furniture",
    name: "Alamo Furniture Outlet",
    kind: "BUSINESS",
    verified: true,
    category: "furniture",
    description: "Floor models and overstock from top brands at outlet prices.",
    where: {
      line1: "4522 Fredericksburg Rd",
      city: "San Antonio",
      region: "TX",
      zip: "78205",
      lat: 29.4241,
      lng: -98.4936,
    },
  },
  {
    handle: "bayou_auto_care",
    name: "Bayou Auto Care",
    kind: "BUSINESS",
    category: "auto-services",
    description: "Oil changes, brakes and state inspections.",
    where: { line1: "2100 Westheimer Rd", city: "Houston", region: "TX", zip: "77002", lat: 29.7589, lng: -95.3677 },
  },
  {
    handle: "deep_ellum_records",
    name: "Deep Ellum Records",
    kind: "BUSINESS",
    category: "books-media",
    description: "New and used vinyl, turntables and listening sessions.",
    where: { line1: "2810 Elm St", city: "Dallas", region: "TX", zip: "75201", lat: 32.7876, lng: -96.7994 },
  },
  {
    handle: "brooklyn_bagel_co",
    name: "Brooklyn Bagel Co.",
    kind: "BUSINESS",
    verified: true,
    category: "cafes-bakeries",
    description: "Hand-rolled, kettle-boiled bagels. Open from 6am.",
    where: { line1: "286 Bedford Ave", city: "Brooklyn", region: "NY", zip: "11211", lat: 40.7145, lng: -73.9565 },
  },
  {
    handle: "midtown_optics",
    name: "Midtown Optics",
    kind: "BUSINESS",
    category: "wellness",
    description: "Eye exams and designer frames in Midtown Manhattan.",
    where: { line1: "350 5th Ave", city: "New York", region: "NY", zip: "10001", lat: 40.7506, lng: -73.9972 },
  },
  {
    handle: "santa_monica_surf",
    name: "Santa Monica Surf Shack",
    kind: "BUSINESS",
    category: "sports-outdoors",
    description: "Board rentals, wetsuits and beginner lessons by the pier.",
    where: {
      line1: "1600 Ocean Front Walk",
      city: "Santa Monica",
      region: "CA",
      zip: "90401",
      lat: 34.0159,
      lng: -118.4965,
    },
  },
  {
    handle: "mission_coffee_lab",
    name: "Mission Coffee Lab",
    kind: "BUSINESS",
    category: "cafes-bakeries",
    description: "Small-batch roaster in the Mission.",
    where: {
      line1: "2901 Mission St",
      city: "San Francisco",
      region: "CA",
      zip: "94110",
      lat: 37.7509,
      lng: -122.4153,
    },
  },
  {
    handle: "windy_city_tech",
    name: "Windy City Tech Resale",
    kind: "BUSINESS",
    category: "computers",
    description: "Refurbished laptops with a 1-year warranty.",
    where: { line1: "233 S Wacker Dr", city: "Chicago", region: "IL", zip: "60606", lat: 41.8789, lng: -87.6359 },
  },
  {
    handle: "emerald_city_yoga",
    name: "Emerald City Yoga",
    kind: "BUSINESS",
    category: "fitness",
    description: "Hot yoga, vinyasa and meditation in Capitol Hill.",
    where: { line1: "1520 Broadway", city: "Seattle", region: "WA", zip: "98122", lat: 47.6145, lng: -122.3205 },
  },
  {
    handle: "miami_spa_house",
    name: "Miami Spa House",
    kind: "BUSINESS",
    category: "skincare",
    description: "Facials and massage in Brickell.",
    where: { line1: "1100 Brickell Ave", city: "Miami", region: "FL", zip: "33131", lat: 25.7663, lng: -80.1917 },
  },
  {
    handle: "denver_gear_swap",
    name: "Denver Gear Swap",
    kind: "INDIVIDUAL",
    category: "camping-hiking",
    description: "Lightly used tents, packs and ski gear.",
    where: { line1: "", city: "Denver", region: "CO", zip: "80202", lat: 39.7527, lng: -104.9992 },
  },
  // Online stores (no address)
  {
    handle: "pixelpeak_store",
    name: "PixelPeak",
    kind: "BUSINESS",
    verified: true,
    category: "tv-audio",
    description: "Headphones, speakers and audio gear, shipped nationwide.",
    where: null,
    website: "https://example.com/pixelpeak",
  },
  {
    handle: "codecraft_courses",
    name: "CodeCraft Courses",
    kind: "BUSINESS",
    category: "online-courses",
    description: "Self-paced developer courses with lifetime access.",
    where: null,
    website: "https://example.com/codecraft",
  },
  {
    handle: "threadline_apparel",
    name: "Threadline Apparel",
    kind: "BUSINESS",
    verified: true,
    category: "mens-clothing",
    description: "Organic cotton basics made to last.",
    where: null,
    website: "https://example.com/threadline",
  },
  {
    handle: "dealscout_sam",
    name: "Sam's Deal Scout",
    kind: "INDIVIDUAL",
    category: "smart-home",
    description: "I hunt the best online prices so you don't have to. Links may be affiliate links.",
    where: null,
  },
];

type D = {
  title: string;
  item?: string;
  category: string;
  type: DealType;
  how: RedemptionMethod;
  kind?: OfferKind;
  /** PERCENT_OFF: the advertised percentage. */
  pct?: number;
  was?: number;
  now?: number;
  summary?: string;
  coupon?: string;
  /** hours ago published */
  age: number;
  /** days until expiry (null = no expiry) */
  expires?: number | null;
  terms?: string;
  availability?: "AVAILABLE" | "LIMITED";
};

const DEALS: Record<string, D[]> = {
  austin_bikeworks: [
    {
      title: "Full tune-up for $59 (reg. $95)",
      category: "cycling",
      type: "SERVICE",
      how: "IN_STORE",
      was: 95,
      now: 59,
      age: 3,
      expires: 14,
      terms: "By appointment. Parts extra.",
    },
    {
      title: "Trek FX 2 hybrid bike – floor model",
      item: "Trek FX 2",
      category: "cycling",
      type: "PHYSICAL_PRODUCT",
      how: "CONTACT_SELLER",
      was: 849,
      now: 649,
      age: 20,
      expires: 10,
      availability: "LIMITED",
    },
    {
      title: "20% off all helmets this week",
      category: "cycling",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      kind: "PERCENT_OFF",
      pct: 20,
      summary: "20% off helmets",
      age: 50,
      expires: 5,
    },
    {
      title: "Free flat fix with any tube purchase",
      category: "cycling",
      type: "SERVICE",
      how: "IN_STORE",
      kind: "FREEBIE",
      summary: "Free flat fix",
      age: 110,
      expires: null,
    },
  ],
  east_side_tacos: [
    {
      title: "2-for-1 breakfast tacos before 10am",
      category: "restaurants",
      type: "FOOD_DINING",
      how: "IN_STORE",
      kind: "BOGO",
      summary: "Buy one, get one",
      age: 1,
      expires: 2,
    },
    {
      title: "Family taco pack for $29.99",
      category: "restaurants",
      type: "FOOD_DINING",
      how: "IN_STORE",
      was: 42,
      now: 29.99,
      age: 30,
      expires: 21,
    },
    {
      title: "Happy hour margaritas $5",
      category: "restaurants",
      type: "FOOD_DINING",
      how: "IN_STORE",
      was: 9,
      now: 5,
      age: 72,
      expires: 30,
      terms: "Mon–Fri 3–6pm. 21+.",
    },
  ],
  lonestar_phone_fix: [
    {
      title: "iPhone 14 screen replacement $129",
      item: "iPhone 14 screen",
      category: "phones-tablets",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 199,
      now: 129,
      age: 6,
      expires: 9,
    },
    {
      title: "Refurbished Pixel 7 128GB – grade A",
      item: "Google Pixel 7",
      category: "phones-tablets",
      type: "PHYSICAL_PRODUCT",
      how: "CONTACT_SELLER",
      was: 449,
      now: 279,
      age: 26,
      expires: 12,
      availability: "LIMITED",
    },
    {
      title: "Battery swap for any iPhone $49",
      category: "phones-tablets",
      type: "SERVICE",
      how: "IN_STORE",
      was: 89,
      now: 49,
      age: 140,
      expires: 25,
    },
  ],
  maria_home_cleaning: [
    {
      title: "First deep clean 30% off (2-bed)",
      category: "home-services",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 180,
      now: 126,
      age: 12,
      expires: 20,
    },
    {
      title: "Move-out cleaning from $149",
      category: "home-services",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 220,
      now: 149,
      age: 96,
      expires: 30,
    },
  ],
  cedar_park_fitness: [
    {
      title: "First month unlimited classes $39",
      category: "fitness",
      type: "SERVICE",
      how: "IN_STORE",
      was: 129,
      now: 39,
      age: 8,
      expires: 18,
    },
    {
      title: "Free intro personal training session",
      category: "fitness",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      kind: "FREEBIE",
      summary: "Free 45-min session",
      age: 60,
      expires: null,
    },
  ],
  alamo_furniture: [
    {
      title: "Sectional sofa floor model – 55% off",
      item: "Modular sectional",
      category: "furniture",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      was: 2199,
      now: 989,
      age: 4,
      expires: 6,
      availability: "LIMITED",
    },
    {
      title: "Solid oak dining table $499",
      item: "Oak dining table",
      category: "furniture",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      was: 899,
      now: 499,
      age: 40,
      expires: 15,
    },
    {
      title: "Memory foam queen mattress $349",
      category: "furniture",
      type: "PHYSICAL_PRODUCT",
      how: "CONTACT_SELLER",
      was: 799,
      now: 349,
      age: 90,
      expires: 30,
    },
  ],
  bayou_auto_care: [
    {
      title: "Synthetic oil change $39.99",
      category: "auto-services",
      type: "SERVICE",
      how: "IN_STORE",
      was: 79.99,
      now: 39.99,
      age: 10,
      expires: 30,
    },
    {
      title: "Front brake pads installed $129",
      category: "auto-services",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 219,
      now: 129,
      age: 75,
      expires: 20,
    },
  ],
  deep_ellum_records: [
    {
      title: "Buy 2 used LPs, get 1 free",
      category: "books-media",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      kind: "BOGO",
      summary: "Buy 2, get 1 free",
      age: 14,
      expires: 7,
    },
    {
      title: "Audio-Technica turntable $119",
      item: "AT-LP60X",
      category: "tv-audio",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      was: 179,
      now: 119,
      age: 55,
      expires: 12,
    },
  ],
  brooklyn_bagel_co: [
    {
      title: "Baker's dozen for the price of 10",
      category: "cafes-bakeries",
      type: "FOOD_DINING",
      how: "IN_STORE",
      kind: "OTHER",
      summary: "13 bagels for $16",
      age: 2,
      expires: 4,
    },
    {
      title: "Free coffee with any bagel sandwich",
      category: "cafes-bakeries",
      type: "FOOD_DINING",
      how: "IN_STORE",
      kind: "FREEBIE",
      summary: "Free drip coffee",
      age: 36,
      expires: 10,
    },
  ],
  midtown_optics: [
    {
      title: "Eye exam + frames $149",
      category: "wellness",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 320,
      now: 149,
      age: 18,
      expires: 25,
    },
    {
      title: "40% off designer sunglasses",
      category: "jewelry-watches",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      kind: "PERCENT_OFF",
      pct: 40,
      summary: "40% off sunglasses",
      age: 100,
      expires: 14,
    },
  ],
  santa_monica_surf: [
    {
      title: "Beginner surf lesson $65 (board included)",
      category: "tours-experiences",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 110,
      now: 65,
      age: 5,
      expires: 30,
    },
    {
      title: "Wetsuit clearance – 50% off",
      category: "sports-outdoors",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      kind: "PERCENT_OFF",
      pct: 50,
      summary: "50% off wetsuits",
      age: 80,
      expires: 8,
    },
  ],
  mission_coffee_lab: [
    {
      title: "12oz single-origin beans $12",
      category: "cafes-bakeries",
      type: "FOOD_DINING",
      how: "IN_STORE",
      was: 19,
      now: 12,
      age: 22,
      expires: 14,
    },
    {
      title: "Latte art workshop $25",
      category: "education-classes",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 45,
      now: 25,
      age: 130,
      expires: 21,
    },
  ],
  windy_city_tech: [
    {
      title: "MacBook Air M2 refurbished $699",
      item: "MacBook Air M2 8/256",
      category: "computers",
      type: "PHYSICAL_PRODUCT",
      how: "CONTACT_SELLER",
      was: 1099,
      now: 699,
      age: 7,
      expires: 10,
      availability: "LIMITED",
    },
    {
      title: "ThinkPad T14 business laptop $389",
      item: "Lenovo ThinkPad T14",
      category: "computers",
      type: "PHYSICAL_PRODUCT",
      how: "IN_STORE",
      was: 749,
      now: 389,
      age: 66,
      expires: 20,
    },
  ],
  emerald_city_yoga: [
    {
      title: "10-class pass $99",
      category: "fitness",
      type: "SERVICE",
      how: "IN_STORE",
      was: 180,
      now: 99,
      age: 15,
      expires: 30,
    },
  ],
  miami_spa_house: [
    {
      title: "60-min massage + facial $129",
      category: "skincare",
      type: "SERVICE",
      how: "CONTACT_SELLER",
      was: 240,
      now: 129,
      age: 9,
      expires: 12,
    },
  ],
  denver_gear_swap: [
    {
      title: "REI 2-person tent, used twice",
      item: "REI Half Dome 2",
      category: "camping-hiking",
      type: "PHYSICAL_PRODUCT",
      how: "CONTACT_SELLER",
      was: 279,
      now: 140,
      age: 28,
      expires: 20,
    },
  ],
  pixelpeak_store: [
    {
      title: "Sony WH-1000XM5 headphones $279",
      item: "Sony WH-1000XM5",
      category: "tv-audio",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      was: 399,
      now: 279,
      age: 2,
      expires: 5,
    },
    {
      title: "Bluetooth bookshelf speakers 35% off",
      category: "tv-audio",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      was: 229,
      now: 149,
      age: 30,
      expires: 12,
    },
    {
      title: "Extra 15% off with code PEAK15",
      category: "tv-audio",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      kind: "PERCENT_OFF",
      pct: 15,
      summary: "15% off sitewide",
      coupon: "PEAK15",
      age: 44,
      expires: 3,
    },
    {
      title: "Wireless earbuds $39",
      category: "tv-audio",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      was: 79,
      now: 39,
      age: 120,
      expires: 18,
    },
  ],
  codecraft_courses: [
    {
      title: "Full-stack TypeScript course $19",
      category: "online-courses",
      type: "DIGITAL_PRODUCT",
      how: "EXTERNAL_LINK",
      was: 129,
      now: 19,
      age: 11,
      expires: 7,
    },
    {
      title: "Annual all-access pass 60% off",
      category: "online-courses",
      type: "SUBSCRIPTION",
      how: "EXTERNAL_LINK",
      was: 240,
      now: 96,
      age: 85,
      expires: 30,
    },
  ],
  threadline_apparel: [
    {
      title: "3-pack organic tees $45",
      category: "mens-clothing",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      was: 75,
      now: 45,
      age: 16,
      expires: 14,
    },
    {
      title: "Free shipping + 20% off with WELCOME20",
      category: "womens-clothing",
      type: "PHYSICAL_PRODUCT",
      how: "EXTERNAL_LINK",
      kind: "PERCENT_OFF",
      pct: 20,
      summary: "20% off first order",
      coupon: "WELCOME20",
      age: 70,
      expires: null,
    },
  ],
  dealscout_sam: [
    {
      title: "Smart plug 4-pack $19.99",
      category: "smart-home",
      type: "PHYSICAL_PRODUCT",
      how: "AFFILIATE_LINK",
      was: 34.99,
      now: 19.99,
      age: 4,
      expires: 3,
    },
    {
      title: "Robot vacuum lowest price ever $149",
      item: "Robot vacuum",
      category: "appliances",
      type: "PHYSICAL_PRODUCT",
      how: "AFFILIATE_LINK",
      was: 299,
      now: 149,
      age: 24,
      expires: 6,
    },
    {
      title: "Video doorbell $59",
      category: "smart-home",
      type: "PHYSICAL_PRODUCT",
      how: "AFFILIATE_LINK",
      was: 99,
      now: 59,
      age: 48,
      expires: 9,
    },
    {
      title: "Mesh Wi-Fi 3-pack $129",
      category: "smart-home",
      type: "PHYSICAL_PRODUCT",
      how: "AFFILIATE_LINK",
      was: 249,
      now: 129,
      age: 160,
      expires: 15,
    },
  ],
};

const DESCRIPTION = (d: D, s: Seller) =>
  `${d.title}.\n\n${s.description}\n\n${d.how === "CONTACT_SELLER" ? "Message or call us to reserve — we reply within a few hours." : d.how === "IN_STORE" ? "Show this deal at the counter." : "Tap Get deal to open the offer."}\n\nThis is demo content for testing Outlert.`;

/* Generated artwork (local storage driver only): abstract covers + initials avatars. */
const LOCAL_MEDIA = !process.env.R2_ACCOUNT_ID;
/** A tiny valid one-page PDF with a line of text (demo verification document). */
function demoPdf(text: string) {
  const safe = text.replace(/[()\\]/g, "");
  const stream = `BT /F1 14 Tf 50 750 Td (${safe}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

async function writeMedia(key: string, svg: string, w: number, h: number) {
  const file = path.resolve(process.env.STORAGE_LOCAL_DIR ?? ".storage", "public", key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, await sharp(Buffer.from(svg)).resize(w, h).webp({ quality: 82 }).toBuffer());
}
function coverSvg(hue: number) {
  const c = (dh: number, l: number) => `hsl(${(hue + dh) % 360} 70% ${l}%)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="512"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="${c(0, 45)}"/><stop offset="1" stop-color="${c(40, 30)}"/></linearGradient></defs><rect width="2048" height="512" fill="url(#g)"/><circle cx="1650" cy="80" r="360" fill="${c(20, 60)}" opacity=".35"/><circle cx="300" cy="560" r="300" fill="${c(60, 55)}" opacity=".3"/><circle cx="1100" cy="420" r="160" fill="#fff" opacity=".08"/></svg>`;
}
function avatarSvg(name: string, hue: number) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="hsl(${hue} 65% 42%)"/><text x="256" y="256" dy=".35em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="210" fill="#fff">${initials}</text></svg>`;
}

/* Deterministic pseudo-random so demo charts are stable between seeds. */
function rng(seed: number) {
  let x = seed % 2147483647 || 1;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}
function pick<T>(r: () => number, weighted: [T, number][]): T {
  const total = weighted.reduce((n, [, w]) => n + w, 0);
  let roll = r() * total;
  for (const [v, w] of weighted) if ((roll -= w) <= 0) return v;
  return weighted[weighted.length - 1]![0];
}

async function seedTraffic(prisma: PrismaClient, now: number) {
  const deals = await prisma.deal.findMany({
    where: { status: "PUBLISHED", channel: { owner: { email: { endsWith: DEMO_DOMAIN } } } },
    select: {
      id: true,
      channelId: true,
      redemptionMethod: true,
      publishedAt: true,
      viewCount: true,
      address: { select: { region: true } },
      channel: { select: { address: { select: { region: true } } } },
    },
  });
  const r = rng(20261121);
  const surfaces: [string, number][] = [
    ["home.near", 34],
    ["home.trending", 14],
    ["search", 16],
    ["category.cycling", 6],
    ["category.restaurants", 6],
    ["deals", 12],
    ["channel", 8],
    ["deal.similar", 4],
  ];
  const refs: [string | null, number][] = [
    ["outlert.com", 70],
    ["google.com", 12],
    [null, 10],
    ["facebook.com", 5],
    ["instagram.com", 3],
  ];
  const devices: [string, number][] = [
    ["mobile", 62],
    ["desktop", 34],
    ["tablet", 4],
  ];
  const countries: [string, number][] = [
    ["US", 92],
    ["CA", 3],
    ["GB", 2],
    ["MX", 2],
    ["IN", 1],
  ];
  const rows: Prisma.AnalyticsEventCreateManyInput[] = [];
  for (let day = 30; day >= 0; day--) {
    const dayStart = now - day * 86_400_000;
    const weekday = new Date(dayStart).getUTCDay();
    const growth = 0.55 + (30 - day) / 45; // traffic grows over the month
    const weekend = weekday === 0 || weekday === 6 ? 1.25 : 1;
    for (const d of deals) {
      if (d.publishedAt && d.publishedAt.getTime() > dayStart + 86_400_000) continue;
      const base = (d.viewCount / 40) * growth * weekend;
      const views = Math.round(base * (0.6 + r() * 0.8));
      const impressions = Math.round(views * (5 + r() * 4));
      const online = d.redemptionMethod === "EXTERNAL_LINK" || d.redemptionMethod === "AFFILIATE_LINK";
      const region = d.address?.region ?? d.channel.address?.region ?? "TX";
      const at = () => new Date(dayStart - r() * 86_400_000 * 0.98);
      const visitor = () => `a_demo${Math.floor(r() * 4000)}`;
      const ctx = () => {
        const country = pick(r, countries);
        return {
          referrerHost: pick(r, refs),
          deviceClass: pick(r, devices),
          countryCode: country,
          region:
            country === "US"
              ? r() < 0.75
                ? region
                : pick(r, [
                    ["CA", 3],
                    ["NY", 3],
                    ["FL", 2],
                    ["IL", 2],
                    ["WA", 1],
                  ])
              : null,
        };
      };
      for (let i = 0; i < impressions; i++)
        rows.push({
          type: "IMPRESSION",
          dealId: d.id,
          channelId: d.channelId,
          visitorId: visitor(),
          surface: pick(r, surfaces),
          position: Math.floor(r() * 12),
          createdAt: at(),
          ...ctx(),
        });
      for (let i = 0; i < views; i++)
        rows.push({
          type: "VIEW",
          dealId: d.id,
          channelId: d.channelId,
          visitorId: visitor(),
          surface: "deal",
          createdAt: at(),
          ...ctx(),
        });
      const clickType = online
        ? d.redemptionMethod === "AFFILIATE_LINK"
          ? "AFFILIATE_CLICK"
          : "OUTBOUND_CLICK"
        : d.redemptionMethod === "IN_STORE"
          ? "DIRECTIONS_CLICK"
          : "CONTACT_CLICK";
      const clicks = Math.round(views * (0.08 + r() * 0.14));
      for (let i = 0; i < clicks; i++)
        rows.push({
          type: clickType,
          dealId: d.id,
          channelId: d.channelId,
          visitorId: visitor(),
          surface: "deal",
          createdAt: at(),
          ...ctx(),
        });
      for (let i = 0; i < Math.round(views * 0.05 * r()); i++)
        rows.push({
          type: "SAVE",
          dealId: d.id,
          channelId: d.channelId,
          visitorId: visitor(),
          createdAt: at(),
          ...ctx(),
        });
      for (let i = 0; i < Math.round(views * 0.02 * r()); i++)
        rows.push({
          type: "SHARE",
          dealId: d.id,
          channelId: d.channelId,
          visitorId: visitor(),
          createdAt: at(),
          ...ctx(),
        });
    }
  }
  // Follow events matching the demo follows, and channel page views.
  const follows = await prisma.follow.findMany({
    where: { createdAt: { gte: new Date(now - 31 * 86_400_000) }, user: { email: { endsWith: DEMO_DOMAIN } } },
    select: { channelId: true, userId: true, createdAt: true },
  });
  for (const f of follows)
    rows.push({
      type: "FOLLOW",
      channelId: f.channelId,
      userId: f.userId,
      visitorId: `u_demo_${f.userId}`,
      createdAt: f.createdAt,
      deviceClass: "mobile",
      countryCode: "US",
    });
  const channelIds = [...new Set(deals.map((d) => d.channelId))];
  for (let day = 30; day >= 0; day--)
    for (const c of channelIds)
      for (let i = 0; i < Math.round(3 + r() * 12); i++)
        rows.push({
          type: "CHANNEL_VIEW",
          channelId: c,
          visitorId: `a_demo${Math.floor(r() * 4000)}`,
          createdAt: new Date(now - day * 86_400_000 - r() * 86_400_000 * 0.98),
          deviceClass: pick(r, devices),
          countryCode: "US",
          referrerHost: pick(r, refs),
        });
  for (let i = 0; i < rows.length; i += 5000) await prisma.analyticsEvent.createMany({ data: rows.slice(i, i + 5000) });
  console.info(`✓ demo traffic: ${rows.length.toLocaleString("en-US")} events over 31 days`);
}

async function removeDemo(prisma: PrismaClient) {
  // The DB refuses to delete the last owner; keep the demo owner when it's the only one (local dev).
  const otherOwners = await prisma.user.count({
    where: { platformRole: "OWNER", status: "ACTIVE", deletedAt: null, NOT: { email: { endsWith: DEMO_DOMAIN } } },
  });
  const users = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_DOMAIN }, ...(otherOwners ? {} : { NOT: { id: "demo_owner" } }) },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return 0;
  const channels = await prisma.channel.findMany({
    where: { ownerId: { in: ids } },
    select: { id: true, addressId: true },
  });
  const deals = await prisma.deal.findMany({
    where: { channelId: { in: channels.map((c) => c.id) } },
    select: { id: true, addressId: true },
  });
  const dealIds = deals.map((d) => d.id);
  await prisma.analyticsEvent.deleteMany({
    where: { OR: [{ dealId: { in: dealIds } }, { channelId: { in: channels.map((c) => c.id) } }] },
  });
  await prisma.dealDailyStat.deleteMany({ where: { dealId: { in: dealIds } } });
  await prisma.channelDailyStat.deleteMany({ where: { channelId: { in: channels.map((c) => c.id) } } });
  await prisma.dealViewHistory.deleteMany({ where: { dealId: { in: dealIds } } });
  await prisma.savedDeal.deleteMany({ where: { dealId: { in: dealIds } } });
  await prisma.dealRiskSignal.deleteMany({ where: { dealId: { in: dealIds } } });
  await prisma.businessVerification.deleteMany({ where: { channelId: { in: channels.map((c) => c.id) } } });
  await prisma.mediaAsset.deleteMany({ where: { ownerId: { in: ids }, purpose: "VERIFICATION_DOC" } });
  await prisma.report.deleteMany({
    where: {
      OR: [{ dealId: { in: dealIds } }, { channelId: { in: channels.map((c) => c.id) } }, { reporterId: { in: ids } }],
    },
  });
  await prisma.moderationAction.deleteMany({
    where: {
      OR: [
        { dealId: { in: dealIds } },
        { actorId: { in: ids } },
        { targetUserId: { in: ids } },
        { channelId: { in: channels.map((c) => c.id) } },
      ],
    },
  });
  await prisma.dealImage.deleteMany({ where: { dealId: { in: dealIds } } });
  await prisma.deal.deleteMany({ where: { id: { in: dealIds } } });
  await prisma.adminGrant.deleteMany({ where: { OR: [{ userId: { in: ids } }, { grantedById: { in: ids } }] } });
  await prisma.follow.deleteMany({ where: { channelId: { in: channels.map((c) => c.id) } } });
  await prisma.channel.deleteMany({ where: { id: { in: channels.map((c) => c.id) } } });
  const addrIds = [...channels.map((c) => c.addressId), ...deals.map((d) => d.addressId)].filter((x): x is string =>
    Boolean(x),
  );
  await prisma.address.deleteMany({ where: { id: { in: addrIds } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  return dealIds.length;
}

async function main() {
  guard();
  const prisma = createClient();
  try {
    const removed = await removeDemo(prisma);
    if (process.argv.includes("--remove")) {
      console.info(`✓ removed demo data (${removed} deals)`);
      return;
    }
    const cats = new Map(
      (await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]),
    );
    const cat = (slug: string) => {
      const id = cats.get(slug);
      if (!id) throw new Error(`Unknown category "${slug}" — run pnpm db:seed first`);
      return id;
    };

    const now = Date.now();
    let dealCount = 0;
    const channelIds: string[] = [];
    let i = 0;
    for (const s of SELLERS) {
      i++;
      const user = await prisma.user.create({
        data: {
          id: `demo_${s.handle}`.slice(0, 32),
          name: s.name,
          email: `${s.handle.replace(/_/g, ".")}${DEMO_DOMAIN}`,
          emailVerified: true,
          countryCode: "US",
        },
      });
      const address = s.where
        ? await prisma.address.create({
            data: {
              line1: s.where.line1 || null,
              city: s.where.city,
              region: s.where.region,
              postalCode: s.where.zip,
              countryCode: "US",
              latitude: s.where.lat,
              longitude: s.where.lng,
            },
          })
        : null;
      const deals = DEALS[s.handle] ?? [];
      const channel = await prisma.channel.create({
        data: {
          ownerId: user.id,
          handle: s.handle,
          name: s.name,
          kind: s.kind,
          description: s.description,
          categoryId: cat(s.category),
          websiteUrl: s.website ?? null,
          phoneE164: s.phone ?? null,
          publicEmail: `hello@${s.handle.replace(/_/g, "")}.example`,
          addressId: address?.id ?? null,
          showAddress: Boolean(s.where?.line1),
          verificationStatus: s.verified ? "VERIFIED" : "UNVERIFIED",
          verifiedAt: s.verified ? new Date(now - 30 * 86_400_000) : null,
          trustLevel: s.verified ? "TRUSTED" : "NEW",
          followerCount: 0,
          activeDealCount: deals.length,
          createdAt: new Date(now - (60 + i * 11) * 86_400_000),
        },
      });

      if (LOCAL_MEDIA) {
        const hue = (i * 47) % 360;
        const coverKey = `channel_cover/demo/${s.handle}/full.webp`;
        const avatarKey = `channel_avatar/demo/${s.handle}/card.webp`;
        await writeMedia(coverKey, coverSvg(hue), 2048, 512);
        await writeMedia(avatarKey, avatarSvg(s.name, hue), 256, 256);
        await prisma.channel.update({ where: { id: channel.id }, data: { coverKey, avatarKey } });
      }
      channelIds.push(channel.id);

      for (const d of deals) {
        const publishedAt = new Date(now - d.age * 3_600_000);
        const kind: OfferKind = d.kind ?? "PRICE_DROP";
        const discount =
          kind === "PERCENT_OFF"
            ? (d.pct ?? null)
            : d.was && d.now
              ? Math.round(((d.was - d.now) / d.was) * 10000) / 100
              : null;
        const isLink = d.how === "EXTERNAL_LINK" || d.how === "AFFILIATE_LINK";
        const url = isLink ? `https://example.com/${s.handle}/${slugify(d.title, 40)}` : null;
        const views = 30 + ((dealCount * 53) % 800);
        await prisma.deal.create({
          data: {
            shortId: createShortId(),
            slug: slugify(d.title),
            channelId: channel.id,
            authorId: user.id,
            title: d.title,
            description: DESCRIPTION(d, s),
            itemName: d.item ?? null,
            dealType: d.type,
            redemptionMethod: d.how,
            offerKind: kind,
            categoryId: cat(d.category),
            originalPrice: d.was ?? null,
            dealPrice: d.now ?? null,
            discountPercent: discount,
            offerSummary: d.summary ?? null,
            couponCode: d.coupon ?? null,
            externalUrl: d.how === "EXTERNAL_LINK" ? url : null,
            affiliateUrl: d.how === "AFFILIATE_LINK" ? url : null,
            outboundHost: url ? "example.com" : null,
            terms: d.terms ?? null,
            availability: d.availability ?? "AVAILABLE",
            expiresAt: new Date(now + (d.expires ?? 30) * 86_400_000), // every live deal has an end date
            status: "PUBLISHED",
            publishedAt,
            firstPublishedAt: publishedAt,
            statusChangedAt: publishedAt,
            createdAt: publishedAt,
            viewCount: views,
            saveCount: Math.floor(views / 12),
            clickCount: Math.floor(views / 5),
            // Pre-computed so "Trending" is meaningful before any real traffic.
            trendingScore: Math.log(1 + views + 3 * (views / 5)) / Math.pow(d.age + 2, 1.5),
          },
        });
        dealCount++;
      }
    }
    // Demo shoppers following a spread of channels (counts stay consistent with Follow rows).
    const fans = 40;
    for (let f = 0; f < fans; f++) {
      const fan = await prisma.user.create({
        data: {
          id: `demo_fan_${f}`,
          name:
            ["Alex", "Sam", "Priya", "Jordan", "Maya", "Diego", "Lena", "Omar"][f % 8] +
            ` ${String.fromCharCode(65 + (f % 26))}.`,
          email: `fan${f}${DEMO_DOMAIN}`,
          emailVerified: true,
          createdAt: new Date(now - (60 - f) * 1.4 * 86_400_000),
        },
      });
      const picks = channelIds.filter((_, idx) => (idx * 7 + f * 3) % 5 < 2 || idx % 6 === f % 6);
      await prisma.follow.createMany({
        data: picks.map((channelId, k) => ({
          userId: fan.id,
          channelId,
          createdAt: new Date(now - (k * 13 + f) * 3_600_000),
        })),
      });
    }
    for (const id of channelIds) {
      await prisma.channel.update({
        where: { id },
        data: {
          followerCount: await prisma.follow.count({ where: { channelId: id } }),
          activeDealCount: await prisma.deal.count({ where: { channelId: id, status: "PUBLISHED" } }),
        },
      });
    }

    // Synthetic traffic for the last 30 days so analytics have realistic shape.
    // (Rolled up afterwards with `pnpm analytics:backfill --days 31`.)
    await seedTraffic(prisma, now);

    // A brand-new channel whose first deals wait in the review queue.
    const freshUser = await prisma.user.create({
      data: {
        id: "demo_fresh_finds",
        name: "Fresh Finds ATX",
        email: `fresh.finds${DEMO_DOMAIN}`,
        emailVerified: true,
      },
    });
    const freshAddr = await prisma.address.create({
      data: { city: "Austin", region: "TX", postalCode: "78745", countryCode: "US", latitude: 30.2, longitude: -97.79 },
    });
    const fresh = await prisma.channel.create({
      data: {
        ownerId: freshUser.id,
        handle: "fresh_finds_atx",
        name: "Fresh Finds ATX",
        kind: "INDIVIDUAL",
        categoryId: cat("phones-tablets"),
        addressId: freshAddr.id,
        trustLevel: "NEW",
        phoneE164: "+15125550177",
        description: "Refurbished phones and gadgets, tested and cleaned.",
      },
    });
    const pending = [
      { title: "iPhone 13 128GB refurbished $349", was: 699, now: 349, item: "Apple iPhone 13", risky: false },
      { title: "AirPods Pro 2 sealed box $59", was: 249, now: 59, item: "AirPods Pro 2", risky: true },
    ];
    for (const [k, p] of pending.entries()) {
      const d = await prisma.deal.create({
        data: {
          shortId: createShortId(),
          slug: slugify(p.title),
          channelId: fresh.id,
          authorId: freshUser.id,
          title: p.title,
          description: p.risky
            ? "Sealed boxes, brand new. Pay by gift card or Zelle only for the fastest pickup. 100% guaranteed!"
            : "Grade A refurbished, new battery, 90-day warranty. Pick up in South Austin or I can meet you.",
          itemName: p.item,
          dealType: "PHYSICAL_PRODUCT",
          redemptionMethod: "CONTACT_SELLER",
          offerKind: "PRICE_DROP",
          categoryId: cat("phones-tablets"),
          originalPrice: p.was,
          dealPrice: p.now,
          discountPercent: Math.round(((p.was - p.now) / p.was) * 10000) / 100,
          status: "PENDING_REVIEW",
          expiresAt: new Date(now + 14 * 86_400_000), // deals in review have an end date too
          statusChangedAt: new Date(now - (k + 1) * 3_600_000),
          riskScore: p.risky ? 75 : 0,
        },
      });
      if (p.risky) {
        await prisma.dealRiskSignal.createMany({
          data: [
            { dealId: d.id, code: "OFF_PLATFORM_PAYMENT", severity: "HIGH" },
            { dealId: d.id, code: "DISCOUNT_EXTREME", severity: "WARN", details: { discount: 76.31 } },
            { dealId: d.id, code: "PRESSURE_LANGUAGE", severity: "WARN" },
          ],
        });
      }
    }

    // Demo moderator who can sign in locally (never created in production; see guard()).
    const mod = await prisma.user.create({
      data: {
        id: "demo_moderator",
        name: "Demo Moderator",
        email: `moderator${DEMO_DOMAIN}`,
        emailVerified: true,
        platformRole: "ADMIN",
      },
    });
    await prisma.account.create({
      data: {
        id: "demo_moderator_cred",
        accountId: mod.id,
        providerId: "credential",
        userId: mod.id,
        password: await hashPassword(DEMO_MODERATOR_PASSWORD),
      },
    });
    // Trust & Safety Lead preset plus analytics.
    const MOD_PERMS = [
      "REPORTS_REVIEW",
      "DEALS_MODERATE",
      "DEALS_REMOVE",
      "USERS_VIEW",
      "USERS_SUSPEND",
      "CHANNELS_REVIEW",
      "CHANNELS_SUSPEND",
      "VERIFICATIONS_DECIDE",
      "APPEALS_DECIDE",
      "AUDIT_VIEW",
      "ANALYTICS_VIEW",
      "ANALYTICS_EXPORT",
    ] as const;
    await prisma.adminGrant.createMany({
      data: MOD_PERMS.map((permission) => ({ userId: mod.id, permission, grantedById: mod.id })),
    });
    console.info(`✓ demo moderator: moderator${DEMO_DOMAIN} / ${DEMO_MODERATOR_PASSWORD}`);

    // Demo seller login (owner of Austin Bikeworks) for trying the business tools locally.
    const sellerId = "demo_austin_bikeworks";
    await prisma.account.create({
      data: {
        id: `${sellerId}_cred`,
        accountId: sellerId,
        providerId: "credential",
        userId: sellerId,
        password: await hashPassword(DEMO_MODERATOR_PASSWORD),
      },
    });
    console.info(`✓ demo seller: austin.bikeworks${DEMO_DOMAIN} / ${DEMO_MODERATOR_PASSWORD}`);

    // Demo owner + analyst (local/preview only) so the whole admin panel can be reviewed.
    const owner = await prisma.user.upsert({
      where: { id: "demo_owner" },
      update: {},
      create: {
        id: "demo_owner",
        name: "Demo Owner",
        email: `owner${DEMO_DOMAIN}`,
        emailVerified: true,
        platformRole: "OWNER",
      },
    });
    await prisma.account.upsert({
      where: { id: "demo_owner_cred" },
      update: {},
      create: {
        id: "demo_owner_cred",
        accountId: owner.id,
        providerId: "credential",
        userId: owner.id,
        password: await hashPassword(DEMO_MODERATOR_PASSWORD),
      },
    });
    const analyst = await prisma.user.create({
      data: {
        id: "demo_analyst",
        name: "Riley Analyst",
        email: `analyst${DEMO_DOMAIN}`,
        emailVerified: true,
        platformRole: "ADMIN",
      },
    });
    await prisma.adminGrant.createMany({
      data: (["ANALYTICS_VIEW", "ANALYTICS_EXPORT"] as const).map((permission) => ({
        userId: analyst.id,
        permission,
        grantedById: owner.id,
      })),
    });
    console.info(`✓ demo owner: owner${DEMO_DOMAIN} / ${DEMO_MODERATOR_PASSWORD}`);

    // Trust & safety: member reports, a removed deal under appeal, a past decided appeal.
    const byTitle = (t: string) =>
      prisma.deal.findFirstOrThrow({
        where: { title: t },
        select: { id: true, channelId: true, channel: { select: { ownerId: true } } },
      });
    const vacuum = await byTitle("Robot vacuum lowest price ever $149");
    await prisma.report.createMany({
      data: [
        {
          reporterId: "demo_fan_3",
          dealId: vacuum.id,
          reason: "MISLEADING_DISCOUNT",
          details: "This vacuum has been $149 at every store for months. The $299 price was never real.",
          createdAt: new Date(now - 26 * 3_600_000),
        },
        {
          reporterId: "demo_fan_8",
          dealId: vacuum.id,
          reason: "MISLEADING_DISCOUNT",
          createdAt: new Date(now - 9 * 3_600_000),
        },
        {
          reporterId: "demo_fan_15",
          dealId: vacuum.id,
          reason: "BROKEN_LINK",
          details: "The link goes to a different model.",
          createdAt: new Date(now - 2 * 3_600_000),
        },
      ],
    });
    const denver = await prisma.channel.findUniqueOrThrow({
      where: { handle: "denver_gear_swap" },
      select: { id: true },
    });
    await prisma.report.create({
      data: {
        reporterId: "demo_fan_21",
        channelId: denver.id,
        reason: "SUSPICIOUS_BUSINESS",
        details: "Asked me to pay a deposit by Zelle before I could see the tent.",
        createdAt: new Date(now - 30 * 3_600_000),
      },
    });

    const earbuds = await byTitle("Wireless earbuds $39");
    const removedAt = new Date(now - 20 * 3_600_000);
    await prisma.deal.update({
      where: { id: earbuds.id },
      data: {
        status: "REMOVED",
        statusChangedAt: removedAt,
        rejectionReason: "This deal was removed because the item appears to be counterfeit.",
      },
    });
    const removal = await prisma.moderationAction.create({
      data: {
        actorId: owner.id,
        type: "REMOVE_DEAL",
        dealId: earbuds.id,
        channelId: earbuds.channelId,
        targetUserId: earbuds.channel.ownerId,
        reasonCode: "COUNTERFEIT",
        publicMessage: "This deal was removed because the item appears to be counterfeit.",
        internalNote: "Photos match a known replica listing.",
        metadata: { from: "PUBLISHED" },
        createdAt: removedAt,
      },
    });
    await prisma.appeal.create({
      data: {
        moderationActionId: removal.id,
        appellantId: earbuds.channel.ownerId,
        message:
          "These are our own-brand earbuds, not a copy of anything. We can send the factory invoice and FCC ID. The photos are ours.",
        createdAt: new Date(now - 6 * 3_600_000),
      },
    });
    await prisma.channel.update({ where: { id: earbuds.channelId }, data: { activeDealCount: { decrement: 1 } } });

    const tacos = await prisma.channel.findUniqueOrThrow({
      where: { handle: "east_side_tacos" },
      select: { id: true, ownerId: true },
    });
    const warn = await prisma.moderationAction.create({
      data: {
        actorId: owner.id,
        type: "WARN_USER",
        channelId: tacos.id,
        targetUserId: tacos.ownerId,
        reasonCode: "SPAM",
        publicMessage: "Spam. Please don't post the same happy-hour deal several times a day.",
        createdAt: new Date(now - 9 * 86_400_000),
      },
    });
    await prisma.appeal.create({
      data: {
        moderationActionId: warn.id,
        appellantId: tacos.ownerId,
        message: "Sorry, my staff posted it from two phones by accident. It won't happen again.",
        status: "UPHELD",
        reviewerId: mod.id,
        decisionNote:
          "Thanks for explaining. The warning stays, but it won't affect your channel if it doesn't happen again.",
        createdAt: new Date(now - 8 * 86_400_000),
        decidedAt: new Date(now - 7 * 86_400_000),
      },
    });

    // Phase 9: a pending business verification with a private document.
    const lonestar = await prisma.channel.findUniqueOrThrow({
      where: { handle: "lonestar_phone_fix" },
      select: { id: true, ownerId: true },
    });
    const docAsset = await prisma.mediaAsset.create({
      data: {
        ownerId: lonestar.ownerId,
        purpose: "VERIFICATION_DOC",
        status: "ATTACHED",
        storageKey: "verification/pending",
        mimeType: "application/pdf",
        attachedAt: new Date(now - 5 * 3_600_000),
      },
    });
    const docKey = `verification/${docAsset.id}.pdf`;
    const docFile = path.resolve(process.env.STORAGE_LOCAL_DIR ?? ".storage", "private", docKey);
    await mkdir(path.dirname(docFile), { recursive: true });
    await writeFile(
      docFile,
      demoPdf("TEXAS SECRETARY OF STATE - CERTIFICATE OF FORMATION - LONE STAR PHONE FIX LLC (DEMO DOCUMENT)"),
    );
    await prisma.mediaAsset.update({ where: { id: docAsset.id }, data: { storageKey: docKey } });
    const encKey = deriveKey(process.env.DATA_ENCRYPTION_KEY || undefined, process.env.BETTER_AUTH_SECRET ?? "");
    await prisma.businessVerification.create({
      data: {
        channelId: lonestar.id,
        submittedById: lonestar.ownerId,
        legalName: "Lone Star Phone Fix LLC",
        registrationNumber: encryptWith(encKey, "0803456721"),
        documentKeys: [docKey],
        status: "PENDING",
        submittedAt: new Date(now - 5 * 3_600_000),
      },
    });
    await prisma.channel.update({ where: { id: lonestar.id }, data: { verificationStatus: "PENDING" } });

    // Phase 9: the demo seller (also a shopper) has interests, follows, a shared collection and a saved search.
    const interestCats = await prisma.category.findMany({
      where: { slug: { in: ["cycling", "sports-outdoors", "tv-audio", "cafes-bakeries"] } },
      select: { id: true, slug: true },
    });
    await prisma.userInterest.createMany({
      data: interestCats.map((c) => ({
        userId: sellerId,
        categoryId: c.id,
        weight: 1,
        source: c.slug === "cafes-bakeries" ? ("INFERRED" as const) : ("EXPLICIT" as const),
      })),
      skipDuplicates: true,
    });
    const followHandles = ["mission_coffee_lab", "santa_monica_surf", "pixelpeak_store", "denver_gear_swap"];
    const followIds = await prisma.channel.findMany({ where: { handle: { in: followHandles } }, select: { id: true } });
    await prisma.follow.createMany({
      data: followIds.map((c) => ({ userId: sellerId, channelId: c.id })),
      skipDuplicates: true,
    });
    const picks = await prisma.deal.findMany({
      where: {
        title: {
          in: [
            "REI 2-person tent, used twice",
            "Beginner surf lesson $65 (board included)",
            "Sony WH-1000XM5 headphones $279",
            "12oz single-origin beans $12",
          ],
        },
      },
      select: { id: true },
    });
    const col = await prisma.dealCollection.create({
      data: {
        userId: sellerId,
        name: "Weekend adventure kit",
        description: "Gear and treats for trips out of town.",
        isPublic: true,
      },
    });
    await prisma.dealCollectionItem.createMany({
      data: picks.map((d, i) => ({ collectionId: col.id, dealId: d.id, addedAt: new Date(now - i * 3_600_000) })),
    });
    await prisma.dealCollection.create({ data: { userId: sellerId, name: "Shop upgrades", isPublic: false } });
    await prisma.savedSearch.create({
      data: {
        userId: sellerId,
        query: "?q=bike",
        label: "“bike”",
        latitude: 30.2672,
        longitude: -97.7431,
        placeLabel: "Austin, TX",
      },
    });
    await prisma.savedSearch.create({
      data: {
        userId: sellerId,
        query: "?category=tv-audio&minDiscount=30",
        label: "TV & Audio · 30%+ off",
        alerts: false,
      },
    });
    console.info(`✓ demo data: ${SELLERS.length} channels, ${dealCount} deals`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
