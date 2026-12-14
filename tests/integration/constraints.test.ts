import { beforeEach, describe, expect, it } from "vitest";
import { createCategory, createChannel, createDeal, createUser, db, pgError, resetDatabase } from "./helpers";

beforeEach(resetDatabase);

async function fixtures() {
  const owner = await createUser();
  const channel = await createChannel(owner.id);
  const category = await createCategory();
  return { owner, channel, category };
}

describe("pricing integrity (CHECK constraints)", () => {
  it("rejects a deal price above the original price", async () => {
    const { owner, channel, category } = await fixtures();
    const err = await pgError(() =>
      createDeal(channel.id, owner.id, category.id, { originalPrice: "50", dealPrice: "60" }),
    );
    expect(err).toMatch(/Deal_price_not_above_original_check/);
  });
  it("rejects negative prices", async () => {
    const { owner, channel, category } = await fixtures();
    expect(
      await pgError(() =>
        createDeal(channel.id, owner.id, category.id, { originalPrice: "-5", dealPrice: "-10", discountPercent: null }),
      ),
    ).toMatch(/non_negative/);
  });
  it("requires both prices for PRICE_DROP but not for BOGO", async () => {
    const { owner, channel, category } = await fixtures();
    expect(
      await pgError(() => createDeal(channel.id, owner.id, category.id, { originalPrice: null, dealPrice: null })),
    ).toMatch(/price_drop_requires_prices/);
    await expect(
      createDeal(channel.id, owner.id, category.id, {
        offerKind: "BOGO",
        originalPrice: null,
        dealPrice: null,
        discountPercent: null,
        offerSummary: "Buy 1 get 1",
      }),
    ).resolves.toBeTruthy();
  });
  it("rejects malformed currency, bad date windows and bad short ids", async () => {
    const { owner, channel, category } = await fixtures();
    expect(await pgError(() => createDeal(channel.id, owner.id, category.id, { currency: "usd" }))).toMatch(
      /currency_format/,
    );
    expect(
      await pgError(() =>
        createDeal(channel.id, owner.id, category.id, {
          startsAt: new Date("2026-12-02"),
          expiresAt: new Date("2026-12-01"),
        }),
      ),
    ).toMatch(/dates_order/);
    expect(await pgError(() => createDeal(channel.id, owner.id, category.id, { shortId: "BAD!" }))).toMatch(
      /short_id_format/,
    );
    // Live, paused and in-review deals must have an end date; drafts may not have one yet.
    expect(
      await pgError(() => createDeal(channel.id, owner.id, category.id, { status: "PUBLISHED", expiresAt: null })),
    ).toMatch(/live_needs_end_date/);
    await createDeal(channel.id, owner.id, category.id, { status: "DRAFT", expiresAt: null });
  });
});

describe("channel handles", () => {
  it("must be lowercase and URL-safe", async () => {
    const u = await createUser();
    expect(await pgError(() => createChannel(u.id, "PizzaPalace"))).toMatch(/handle_format/);
    expect(await pgError(() => createChannel(u.id, "pizza palace"))).toMatch(/handle_format/);
    await expect(createChannel(u.id, "pizza_palace")).resolves.toBeTruthy();
  });
});

describe("reports", () => {
  it("target exactly one thing", async () => {
    const { owner, channel, category } = await fixtures();
    const deal = await createDeal(channel.id, owner.id, category.id);
    expect(await pgError(() => db().report.create({ data: { reason: "SPAM" } }))).toMatch(/one_target/);
    expect(
      await pgError(() => db().report.create({ data: { reason: "SPAM", dealId: deal.id, channelId: channel.id } })),
    ).toMatch(/one_target/);
  });
  it("allow only one open report per user per deal, but a new one after resolution", async () => {
    const { owner, channel, category } = await fixtures();
    const deal = await createDeal(channel.id, owner.id, category.id);
    const reporter = await createUser();
    const first = await db().report.create({ data: { reason: "SPAM", dealId: deal.id, reporterId: reporter.id } });
    // The trigger raises SQLSTATE 23505, which Prisma surfaces as P2002 (unique violation).
    await expect(
      db().report.create({ data: { reason: "FRAUD", dealId: deal.id, reporterId: reporter.id } }),
    ).rejects.toMatchObject({ code: "P2002" });
    await db().report.update({ where: { id: first.id }, data: { status: "DISMISSED" } });
    await expect(
      db().report.create({ data: { reason: "FRAUD", dealId: deal.id, reporterId: reporter.id } }),
    ).resolves.toBeTruthy();
  });
});

describe("last-owner protection (trigger)", () => {
  it("blocks demoting, suspending or deleting the only active owner", async () => {
    const owner = await createUser({ platformRole: "OWNER" });
    expect(await pgError(() => db().user.update({ where: { id: owner.id }, data: { platformRole: "ADMIN" } }))).toMatch(
      /last active owner/,
    );
    expect(await pgError(() => db().user.update({ where: { id: owner.id }, data: { status: "SUSPENDED" } }))).toMatch(
      /last active owner/,
    );
    expect(await pgError(() => db().user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } }))).toMatch(
      /last active owner/,
    );
    expect(await pgError(() => db().user.delete({ where: { id: owner.id } }))).toMatch(/last active owner/);
  });
  it("allows it once another active owner exists", async () => {
    const a = await createUser({ platformRole: "OWNER" });
    await createUser({ platformRole: "OWNER" });
    await expect(db().user.update({ where: { id: a.id }, data: { platformRole: "ADMIN" } })).resolves.toMatchObject({
      platformRole: "ADMIN",
    });
  });
  it("does not count a suspended owner as a remaining owner", async () => {
    const a = await createUser({ platformRole: "OWNER" });
    await createUser({ platformRole: "OWNER", status: "SUSPENDED" });
    expect(await pgError(() => db().user.update({ where: { id: a.id }, data: { platformRole: "USER" } }))).toMatch(
      /last active owner/,
    );
  });
});

describe("audit log is append-only (trigger)", () => {
  it("rejects updates and deletes", async () => {
    const actor = await createUser();
    const row = await db().auditLog.create({
      data: { actorId: actor.id, action: "test.x", entityType: "User", entityId: actor.id },
    });
    expect(await pgError(() => db().auditLog.update({ where: { id: row.id }, data: { action: "tampered" } }))).toMatch(
      /append-only/,
    );
    expect(await pgError(() => db().auditLog.delete({ where: { id: row.id } }))).toMatch(/append-only/);
  });
  it("still lets a user be erased (FK nulls actorId, history kept)", async () => {
    const actor = await createUser();
    const row = await db().auditLog.create({
      data: { actorId: actor.id, action: "test.y", entityType: "User", entityId: actor.id },
    });
    await db().user.delete({ where: { id: actor.id } });
    const after = await db().auditLog.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.actorId).toBeNull();
    expect(after.action).toBe("test.y");
  });
});

describe("category tree depth (trigger)", () => {
  it("allows two levels and rejects a third", async () => {
    const root = await createCategory("root-a");
    const child = await createCategory("child-a", root.id);
    expect(await pgError(() => createCategory("grandchild-a", child.id))).toMatch(/two levels/);
  });
  it("rejects turning a parent into a child", async () => {
    const r1 = await createCategory("r1");
    await createCategory("c1", r1.id);
    const r2 = await createCategory("r2");
    expect(await pgError(() => db().category.update({ where: { id: r1.id }, data: { parentId: r2.id } }))).toMatch(
      /subcategories cannot/,
    );
  });
});

describe("referential integrity", () => {
  it("restricts deleting a channel owner while they own a channel", async () => {
    const u = await createUser();
    await createChannel(u.id);
    expect(await pgError(() => db().user.delete({ where: { id: u.id } }))).toBeTruthy();
  });
  it("cascades a user's saves and follows on deletion", async () => {
    const { owner, channel, category } = await fixtures();
    const deal = await createDeal(channel.id, owner.id, category.id);
    const buyer = await createUser();
    await db().savedDeal.create({ data: { userId: buyer.id, dealId: deal.id } });
    await db().follow.create({ data: { userId: buyer.id, channelId: channel.id } });
    await db().user.delete({ where: { id: buyer.id } });
    expect(await db().savedDeal.count()).toBe(0);
    expect(await db().follow.count()).toBe(0);
  });
});
