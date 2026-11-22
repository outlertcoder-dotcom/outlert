import { beforeAll, describe, expect, it } from "vitest";
import { seedCategories, seedSettings } from "../../prisma/seed";
import { consume, enforceRateLimit, __resetMemoryRateLimitsForTests } from "@/server/ratelimit";
import { writeAudit } from "@/server/audit";
import { createUser, db, resetDatabase } from "./helpers";

beforeAll(resetDatabase);

describe("seed", () => {
  it("is idempotent and builds a two-level tree", async () => {
    await seedCategories(db());
    await seedCategories(db());
    await seedSettings(db());
    await seedSettings(db());
    const roots = await db().category.count({ where: { parentId: null } });
    const total = await db().category.count();
    expect(roots).toBe(13);
    expect(total).toBe(69);
    expect(await db().platformSetting.findUnique({ where: { key: "channels.maxPerUser" } })).toMatchObject({
      value: 1,
    });
  });
  it("never overwrites a setting the owner changed", async () => {
    await db().platformSetting.update({ where: { key: "channels.maxPerUser" }, data: { value: 3 } });
    await seedSettings(db());
    expect(await db().platformSetting.findUnique({ where: { key: "channels.maxPerUser" } })).toMatchObject({
      value: 3,
    });
  });
});

describe("rate limiting (memory store in tests)", () => {
  it("allows up to max, then blocks with retryAfter", async () => {
    __resetMemoryRateLimitsForTests();
    const rule = { window: 60, max: 3 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consume("t:1", rule));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3]?.retryAfter).toBeGreaterThan(0);
  });
  it("enforceRateLimit throws RATE_LIMITED", async () => {
    __resetMemoryRateLimitsForTests();
    for (let i = 0; i < 10; i++) await enforceRateLimit("report.create", "u-1");
    await expect(enforceRateLimit("report.create", "u-1")).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
    await expect(enforceRateLimit("report.create", "u-2")).resolves.toBeUndefined();
  });
});

describe("audit log writer", () => {
  it("records actor, change and a hashed IP inside a transaction", async () => {
    const owner = await createUser({ platformRole: "OWNER" });
    await db().$transaction(async (tx) => {
      await writeAudit(
        {
          actorId: owner.id,
          actorRole: "OWNER",
          action: "settings.update",
          entityType: "PlatformSetting",
          entityId: "x",
          before: { a: 1 },
          after: { a: 2 },
          ip: "203.0.113.9",
        },
        tx,
      );
    });
    const row = await db().auditLog.findFirstOrThrow({ where: { action: "settings.update" } });
    expect(row.after).toEqual({ a: 2 });
    expect(row.ipHash).toMatch(/^[0-9a-f]{32}$/);
    expect(row.ipHash).not.toContain("203.0.113.9");
  });
});
