/**
 * Idempotent seed. Safe to run on every environment, including production:
 *   - upserts the category tree and platform settings defaults
 *   - promotes OWNER_EMAIL to OWNER if that user exists (sign up first, verify, then seed)
 * Run: pnpm db:seed
 */
import { neonConfig } from "@neondatabase/serverless";
import { config as loadEnv } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import ws from "ws";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { CATEGORY_TREE, PLATFORM_SETTING_DEFAULTS } from "./seed-data";

function createClient() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    neonConfig.webSocketConstructor = ws;
    return new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

export async function seedCategories(prisma: PrismaClient) {
  let order = 0;
  for (const parent of CATEGORY_TREE) {
    const p = await prisma.category.upsert({
      where: { slug: parent.slug },
      create: { slug: parent.slug, name: parent.name, icon: parent.icon, sortOrder: order },
      update: { name: parent.name, icon: parent.icon, sortOrder: order },
    });
    order += 10;
    let childOrder = 0;
    for (const [slug, name] of parent.children) {
      await prisma.category.upsert({
        where: { slug },
        create: { slug, name, parentId: p.id, sortOrder: childOrder },
        update: { name, parentId: p.id, sortOrder: childOrder },
      });
      childOrder += 10;
    }
  }
}

export async function seedSettings(prisma: PrismaClient) {
  for (const [key, value] of Object.entries(PLATFORM_SETTING_DEFAULTS)) {
    // Only create: never overwrite a value an owner has changed.
    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue },
      update: {},
    });
  }
}

async function bootstrapOwner(prisma: PrismaClient) {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.info("  OWNER_EMAIL not set; skipping owner bootstrap.");
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.info(`  No user with ${email} yet. Sign up and verify that email, then run the seed again.`);
    return;
  }
  if (!user.emailVerified) {
    console.info(`  ${email} has not verified their email yet; owner not granted.`);
    return;
  }
  if (user.platformRole === "OWNER") {
    console.info(`  ${email} is already an owner.`);
    return;
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { platformRole: "OWNER" } });
    await tx.auditLog.create({
      data: {
        actorId: null,
        action: "owner.bootstrap",
        entityType: "User",
        entityId: user.id,
        before: { platformRole: user.platformRole },
        after: { platformRole: "OWNER" },
      },
    });
  });
  console.info(`  Promoted ${email} to OWNER.`);
}

async function main() {
  // Loaded here, not at import time: tests import the seed helpers and must not pick up .env.
  loadEnv({ quiet: true });
  const prisma = createClient();
  try {
    console.info("Seeding categories…");
    await seedCategories(prisma);
    console.info("Seeding platform settings…");
    await seedSettings(prisma);
    console.info("Owner bootstrap…");
    await bootstrapOwner(prisma);
    const [categories, settings] = await Promise.all([prisma.category.count(), prisma.platformSetting.count()]);
    console.info(`Done: ${categories} categories, ${settings} settings.`);
  } finally {
    await prisma.$disconnect();
  }
}

// Allow importing the helpers from tests without running main().
if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
