import { randomUUID } from "node:crypto";
import { getDb } from "@/server/db/client";

export const db = () => getDb();

/** Empty every application table (keeps the schema, resets identities). */
export async function resetDatabase() {
  const rows = await db().$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  // Triggers (last-owner, audit append-only) would block TRUNCATE-adjacent cleanup; TRUNCATE doesn't fire row triggers.
  await db().$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function createUser(
  over: Partial<{
    email: string;
    name: string;
    platformRole: "USER" | "ADMIN" | "OWNER";
    emailVerified: boolean;
    status: "ACTIVE" | "SUSPENDED";
  }> = {},
) {
  return db().user.create({
    data: {
      id: randomUUID(),
      name: over.name ?? "Test User",
      email: over.email ?? `user-${randomUUID()}@example.com`,
      emailVerified: over.emailVerified ?? true,
      platformRole: over.platformRole ?? "USER",
      status: over.status ?? "ACTIVE",
    },
  });
}

export async function createCategory(slug = `cat-${randomUUID().slice(0, 8)}`, parentId?: string) {
  return db().category.create({ data: { slug, name: slug, parentId } });
}

export async function createChannel(ownerId: string, handle = `ch_${randomUUID().replace(/-/g, "").slice(0, 10)}`) {
  return db().channel.create({ data: { ownerId, handle, name: "Test Channel" } });
}

export async function createDeal(
  channelId: string,
  authorId: string,
  categoryId: string,
  over: Record<string, unknown> = {},
) {
  return db().deal.create({
    data: {
      shortId: randomUUID().replace(/-/g, "").slice(0, 8),
      slug: "test-deal",
      channelId,
      authorId,
      categoryId,
      title: "Test deal",
      description: "A deal used in tests",
      dealType: "PHYSICAL_PRODUCT",
      redemptionMethod: "EXTERNAL_LINK",
      offerKind: "PRICE_DROP",
      originalPrice: "100.0000",
      dealPrice: "65.0000",
      discountPercent: "35.00",
      externalUrl: "https://shop.example.com/item",
      // Live deals must have an end date (deal_live_needs_end_date).
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      ...over,
    },
  });
}

/** Run a statement and return the Postgres error message (or null). */
export async function pgError(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** An Actor (what guards return) for a user row. */
export async function actorFor(userId: string) {
  const u = await getDb().user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, platformRole: true, status: true, emailVerified: true },
  });
  return { ...u, permissions: [] as const };
}
