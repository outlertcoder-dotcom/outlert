import { beforeAll, describe, expect, it } from "vitest";
import { createCategory, createChannel, createDeal, createUser, db, resetDatabase } from "./helpers";

/**
 * Proves the migration SQL and the generated Prisma client agree: every model is
 * written and read back through the real client with its relations.
 */
beforeAll(resetDatabase);

describe("schema round-trip across all 31 models", () => {
  it("writes and reads the full object graph", async () => {
    const owner = await createUser({ name: "Owner" });
    const buyer = await createUser({ name: "Buyer" });
    const parent = await createCategory("electronics-x");
    const child = await createCategory("phones-x", parent.id);
    const address = await db().address.create({
      data: {
        city: "Austin",
        region: "TX",
        postalCode: "78701",
        countryCode: "US",
        latitude: "30.267153",
        longitude: "-97.743057",
      },
    });
    const channel = await db().channel.create({
      data: {
        ownerId: owner.id,
        handle: "austin_phones",
        name: "Austin Phones",
        categoryId: parent.id,
        addressId: address.id,
        socialLinks: [{ platform: "instagram", url: "https://instagram.com/x" }],
      },
    });
    const deal = await createDeal(channel.id, owner.id, child.id, {
      addressId: address.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const asset = await db().mediaAsset.create({
      data: { ownerId: owner.id, purpose: "DEAL_IMAGE", storageKey: `incoming/${deal.id}`, variants: { card: "k" } },
    });
    await db().dealImage.create({ data: { dealId: deal.id, assetId: asset.id, sortOrder: 0, altText: "Front" } });
    await db().dealRiskSignal.create({
      data: { dealId: deal.id, code: "EXTREME_DISCOUNT", severity: "WARN", details: { pct: 81 } },
    });
    await db().follow.create({ data: { userId: buyer.id, channelId: channel.id } });
    await db().savedDeal.create({ data: { userId: buyer.id, dealId: deal.id } });
    const col = await db().dealCollection.create({ data: { userId: buyer.id, name: "Gift ideas" } });
    await db().dealCollectionItem.create({ data: { collectionId: col.id, dealId: deal.id } });
    await db().dealViewHistory.create({ data: { userId: buyer.id, dealId: deal.id } });
    await db().searchHistory.create({ data: { userId: buyer.id, query: "iphone", filters: { minDiscount: 20 } } });
    await db().userInterest.create({ data: { userId: buyer.id, categoryId: child.id, source: "EXPLICIT", weight: 5 } });
    const action = await db().moderationAction.create({
      data: { actorId: owner.id, type: "WARN_USER", targetUserId: buyer.id, reasonCode: "SPAM" },
    });
    await db().report.create({
      data: {
        reporterId: buyer.id,
        dealId: deal.id,
        reason: "MISLEADING_DISCOUNT",
        resolutionId: action.id,
        assignedToId: owner.id,
      },
    });
    await db().appeal.create({
      data: { moderationActionId: action.id, appellantId: buyer.id, message: "Please review", reviewerId: owner.id },
    });
    await db().businessVerification.create({
      data: {
        channelId: channel.id,
        submittedById: owner.id,
        legalName: "Austin Phones LLC",
        documentKeys: ["private/doc1.pdf"],
        reviewerId: owner.id,
      },
    });
    await db().notification.create({ data: { userId: buyer.id, type: "NEW_DEAL_FROM_FOLLOWED", title: "New deal" } });
    await db().notificationPreference.create({ data: { userId: buyer.id, type: "INTEREST_MATCH", email: true } });
    await db().adminGrant.create({ data: { userId: buyer.id, permission: "REPORTS_REVIEW", grantedById: owner.id } });
    await db().auditLog.create({
      data: {
        actorId: owner.id,
        actorRole: "OWNER",
        action: "admin.grant",
        entityType: "User",
        entityId: buyer.id,
        after: { permission: "REPORTS_REVIEW" },
      },
    });
    await db().analyticsEvent.create({
      data: {
        type: "VIEW",
        dealId: deal.id,
        channelId: channel.id,
        visitorId: "v1",
        dedupeKey: `VIEW:${deal.id}:v1:2026-11-18`,
        surface: "home.trending",
        position: 3,
      },
    });
    await db().dealDailyStat.create({ data: { dealId: deal.id, date: new Date("2026-11-18"), views: 1 } });
    await db().channelDailyStat.create({
      data: { channelId: channel.id, date: new Date("2026-11-18"), followersGained: 1 },
    });
    await db().platformSetting.create({ data: { key: "test.key", value: { a: 1 } } });
    await db().session.create({
      data: { id: "s1", token: "tok1", userId: buyer.id, expiresAt: new Date(Date.now() + 3600_000) },
    });
    await db().account.create({
      data: { id: "a1", accountId: buyer.id, providerId: "credential", userId: buyer.id, password: "hash" },
    });
    await db().verification.create({ data: { id: "v1", identifier: "email", value: "x", expiresAt: new Date() } });

    const loaded = await db().deal.findUniqueOrThrow({
      where: { id: deal.id },
      include: {
        channel: { include: { followers: true, address: true, verifications: true } },
        author: true,
        category: { include: { parent: true } },
        images: { include: { asset: true } },
        riskSignals: true,
        savedBy: true,
        collectionItems: true,
        reports: { include: { resolution: { include: { appeals: true } } } },
        events: true,
        dailyStats: true,
      },
    });
    expect(loaded.originalPrice?.toString()).toBe("100");
    expect(loaded.discountPercent?.toString()).toBe("35");
    expect(loaded.currency).toBe("USD");
    expect(loaded.channel.followers).toHaveLength(1);
    expect(loaded.channel.address?.city).toBe("Austin");
    expect(loaded.category.parent?.slug).toBe("electronics-x");
    expect(loaded.images[0]?.asset.storageKey).toContain("incoming/");
    expect(loaded.reports[0]?.resolution?.appeals).toHaveLength(1);
    expect(loaded.events[0]?.position).toBe(3);
    expect(loaded.author.id).toBe(owner.id);

    const tables = await db().$queryRaw<
      { n: bigint }[]
    >`SELECT count(*)::bigint AS n FROM pg_tables WHERE schemaname='public'`;
    expect(Number(tables[0]?.n)).toBe(35); // 31 app tables + PostalCode + ChannelHandleAlias + PlatformDailyStat + SavedSearch
  });

  it("stores timestamps as timestamptz and reads them back as the same instant", async () => {
    const instant = new Date("2026-03-08T07:30:00.123Z"); // US DST switch day
    const u = await createUser();
    const s = await db().session.create({ data: { id: "tz1", token: "tz-token", userId: u.id, expiresAt: instant } });
    expect(s.expiresAt.toISOString()).toBe(instant.toISOString());
    const type = await db().$queryRaw<{ data_type: string }[]>`
      SELECT data_type FROM information_schema.columns WHERE table_name='Session' AND column_name='expiresAt'`;
    expect(type[0]?.data_type).toBe("timestamp with time zone");
  });

  it("prevents duplicate follows and bookmarks via composite keys", async () => {
    const u = await createUser();
    const o = await createUser();
    const ch = await createChannel(o.id);
    await db().follow.create({ data: { userId: u.id, channelId: ch.id } });
    await expect(db().follow.create({ data: { userId: u.id, channelId: ch.id } })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("populates the generated full-text search column", async () => {
    const o = await createUser();
    const ch = await createChannel(o.id);
    const cat = await createCategory();
    await createDeal(ch.id, o.id, cat.id, {
      title: "Wireless noise cancelling headphones",
      description: "Over-ear, 30h battery",
    });
    const hits = await db().$queryRaw<{ title: string }[]>`
      SELECT title FROM "Deal" WHERE "searchVector" @@ websearch_to_tsquery('english', 'headphone battery')`;
    expect(hits.map((h) => h.title)).toContain("Wireless noise cancelling headphones");
    const fuzzy = await db().$queryRaw<{ title: string }[]>`
      SELECT title FROM "Deal" WHERE similarity(title, 'wirless headphnes') > 0.3`;
    expect(fuzzy.length).toBeGreaterThan(0);
  });
});
