import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { devOutbox } from "@/server/mail/client";
import { maybeBootstrapOwner, onNewSession, onUserVerified } from "@/server/modules/account/lifecycle";
import {
  deleteAccount,
  exportAccountData,
  listSessions,
  revokeOtherSessions,
  revokeSession,
  setInterests,
  updateProfile,
} from "@/server/modules/account/service";
import { checkHandle, createChannel } from "@/server/modules/channels/service";
import type { Actor } from "@/server/auth/permissions";
import { createCategory, createChannel as createChannelRow, createUser, db, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
  devOutbox.length = 0;
});

const asActor = (u: { id: string; platformRole: "USER" | "ADMIN" | "OWNER"; emailVerified: boolean }): Actor => ({
  id: u.id,
  platformRole: u.platformRole,
  status: "ACTIVE",
  emailVerified: u.emailVerified,
  permissions: [],
});

async function session(userId: string, ua: string) {
  return db().session.create({
    data: {
      id: randomUUID(),
      token: randomUUID(),
      userId,
      userAgent: ua,
      ipAddress: "203.0.113.42",
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
}
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

describe("owner bootstrap", () => {
  it("promotes OWNER_EMAIL once verified, audits it, and notifies", async () => {
    const u = await createUser({ email: "owner@example.com" });
    await onUserVerified(u.id);
    expect((await db().user.findUniqueOrThrow({ where: { id: u.id } })).platformRole).toBe("OWNER");
    expect(await db().auditLog.count({ where: { action: "owner.bootstrap", entityId: u.id } })).toBe(1);
    const titles = (await db().notification.findMany({ where: { userId: u.id } })).map((n) => n.title);
    expect(titles).toEqual(expect.arrayContaining(["Welcome to Outlert", "You're the platform owner"]));
  });
  it("matches the email case-insensitively", async () => {
    const u = await createUser({ email: "Owner@Example.com" });
    expect(await maybeBootstrapOwner(u.id)).toBe(true);
  });
  it("never promotes another email, an unverified email, or when an owner exists", async () => {
    const other = await createUser({ email: "someone@example.com" });
    expect(await maybeBootstrapOwner(other.id)).toBe(false);
    const unverified = await createUser({ email: "owner@example.com", emailVerified: false });
    expect(await maybeBootstrapOwner(unverified.id)).toBe(false);
    await db().user.update({ where: { id: unverified.id }, data: { email: "x@example.com" } });
    await createUser({ platformRole: "OWNER" });
    const late = await createUser({ email: "owner@example.com" });
    expect(await maybeBootstrapOwner(late.id)).toBe(false);
  });
  it("is safe under concurrent verification", async () => {
    const u = await createUser({ email: "owner@example.com" });
    const results = await Promise.all([
      maybeBootstrapOwner(u.id),
      maybeBootstrapOwner(u.id),
      maybeBootstrapOwner(u.id),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await db().auditLog.count({ where: { action: "owner.bootstrap" } })).toBe(1);
  });
});

describe("new-device security alerts", () => {
  it("skips the first ever session and known devices, alerts on a new device", async () => {
    const u = await createUser();
    const s1 = await session(u.id, MAC_CHROME);
    await onNewSession(s1);
    const s2 = await session(u.id, MAC_CHROME);
    await onNewSession(s2);
    expect(await db().notification.count({ where: { userId: u.id, type: "SECURITY_ALERT" } })).toBe(0);
    const s3 = await session(u.id, IPHONE);
    await onNewSession(s3);
    const alerts = await db().notification.findMany({ where: { userId: u.id, type: "SECURITY_ALERT" } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.body).toContain("Safari on iPhone");
  });
});

describe("profile and interests", () => {
  it("normalizes optional fields", async () => {
    const u = await createUser();
    await updateProfile(u.id, { name: "Grace", countryCode: "CA", postalCode: "k1a 0b1", cityId: null, timeZone: "" });
    const after = await db().user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after).toMatchObject({ name: "Grace", countryCode: "CA", postalCode: "K1A 0B1", timeZone: null });
  });
  it("replaces explicit interests and rejects inactive categories", async () => {
    const u = await createUser();
    const a = await createCategory("int-a");
    const b = await createCategory("int-b");
    const off = await db().category.create({ data: { slug: "int-off", name: "off", isActive: false } });
    await setInterests(u.id, [a.id, b.id]);
    await setInterests(u.id, [b.id]);
    expect((await db().userInterest.findMany({ where: { userId: u.id } })).map((i) => i.categoryId)).toEqual([b.id]);
    await expect(setInterests(u.id, [off.id])).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("sessions", () => {
  it("lists with masked IPs and the current one first", async () => {
    const u = await createUser();
    const a = await session(u.id, MAC_CHROME);
    const b = await session(u.id, IPHONE);
    const rows = await listSessions(u.id, b.id);
    expect(rows[0]).toMatchObject({
      id: b.id,
      current: true,
      label: "Safari on iPhone",
      device: "mobile",
      ip: "203.0.113.x",
    });
    expect(rows.map((r) => r.id)).toContain(a.id);
  });
  it("revokes only the caller's own non-current sessions", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const a1 = await session(alice.id, MAC_CHROME);
    const a2 = await session(alice.id, IPHONE);
    const b1 = await session(bob.id, MAC_CHROME);
    await expect(revokeSession(alice.id, b1.id, a1.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(revokeSession(alice.id, a1.id, a1.id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await revokeSession(alice.id, a2.id, a1.id);
    expect(await db().session.count({ where: { userId: alice.id } })).toBe(1);
    await session(alice.id, IPHONE);
    expect(await revokeOtherSessions(alice.id, a1.id)).toBe(1);
    expect(await db().session.count({ where: { userId: bob.id } })).toBe(1);
  });
});

describe("account deletion", () => {
  it("anonymizes, frees the email, removes personal lists and credentials, keeps history", async () => {
    const u = await createUser({ email: "leaving@example.com", name: "Leaving User" });
    const cat = await createCategory("del-cat");
    const owner = await createUser();
    const ch = await createChannelRow(owner.id);
    await db().follow.create({ data: { userId: u.id, channelId: ch.id } });
    await db().userInterest.create({ data: { userId: u.id, categoryId: cat.id, source: "EXPLICIT" } });
    await session(u.id, MAC_CHROME);
    await db().account.create({
      data: { id: randomUUID(), accountId: u.id, providerId: "credential", userId: u.id, password: "hash" },
    });
    const myChannel = await createChannelRow(u.id);

    await deleteAccount(u.id);

    const after = await db().user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.status).toBe("DEACTIVATED");
    expect(after.deletedAt).not.toBeNull();
    expect(after.email).toBe(`deleted+${u.id}@deleted.invalid`);
    expect(after.name).toBe("Deleted user");
    expect(await db().session.count({ where: { userId: u.id } })).toBe(0);
    expect(await db().account.count({ where: { userId: u.id } })).toBe(0);
    expect(await db().follow.count({ where: { userId: u.id } })).toBe(0);
    expect(await db().userInterest.count({ where: { userId: u.id } })).toBe(0);
    expect((await db().channel.findUniqueOrThrow({ where: { id: myChannel.id } })).status).toBe("DEACTIVATED");
    expect(await db().auditLog.count({ where: { action: "user.delete_self", entityId: u.id } })).toBe(1);
    expect(devOutbox.map((m) => m.subject)).toContain("Your Outlert account was deleted");
    // The address can be registered again.
    await expect(createUser({ email: "leaving@example.com" })).resolves.toBeTruthy();
  });
  it("refuses to delete the last active owner", async () => {
    const owner = await createUser({ platformRole: "OWNER" });
    await expect(deleteAccount(owner.id)).rejects.toMatchObject({ code: "LAST_OWNER" });
    expect((await db().user.findUniqueOrThrow({ where: { id: owner.id } })).status).toBe("ACTIVE");
  });
});

describe("data export", () => {
  it("contains the user's data and no secrets", async () => {
    const u = await createUser({ email: "export@example.com" });
    await db().account.create({
      data: { id: randomUUID(), accountId: u.id, providerId: "credential", userId: u.id, password: "SECRET-HASH" },
    });
    await db().twoFactor.create({
      data: { id: randomUUID(), userId: u.id, secret: "TOTP-SECRET", backupCodes: "CODES" },
    });
    await session(u.id, MAC_CHROME);
    const out = JSON.stringify(await exportAccountData(u.id));
    expect(out).toContain("export@example.com");
    expect(out).toContain('"providerId":"credential"');
    for (const secret of ["SECRET-HASH", "TOTP-SECRET", "CODES", '"token"', '"password"'])
      expect(out).not.toContain(secret);
  });
});

describe("channel upgrade", () => {
  it("checks handles case-insensitively and rejects reserved/invalid ones", async () => {
    const o = await createUser();
    await createChannelRow(o.id, "taken_handle");
    expect(await checkHandle("Taken_Handle")).toMatchObject({ available: false, reason: "TAKEN" });
    expect(await checkHandle("@fresh_one")).toEqual({ available: true, handle: "fresh_one" });
    expect(await checkHandle("admin")).toMatchObject({ available: false, reason: "INVALID" });
    expect(await checkHandle("x")).toMatchObject({ available: false, reason: "INVALID" });
  });

  const input = (categoryId: string, handle = "my_shop") => ({
    name: "My Shop",
    handle,
    kind: "BUSINESS" as const,
    categoryId,
    countryCode: "US",
    cityId: null,
    city: "Austin",
    region: "TX",
    postalCode: "78701",
    acceptSellerTerms: true as const,
  });

  it("creates the channel + address, audits, notifies; keeps the user id", async () => {
    const u = await createUser();
    const cat = await createCategory("ch-cat");
    const ch = await createChannel(asActor(u), input(cat.id));
    const row = await db().channel.findUniqueOrThrow({ where: { id: ch.id }, include: { address: true } });
    expect(row).toMatchObject({
      ownerId: u.id,
      handle: "my_shop",
      kind: "BUSINESS",
      trustLevel: "NEW",
      status: "ACTIVE",
    });
    expect(row.address).toMatchObject({ city: "Austin", region: "TX", countryCode: "US" });
    expect(await db().auditLog.count({ where: { action: "channel.create", entityId: ch.id } })).toBe(1);
    expect(await db().notification.count({ where: { userId: u.id, title: { contains: "@my_shop" } } })).toBe(1);
  });

  it("allows one channel per user (even when two requests race)", async () => {
    const u = await createUser();
    const cat = await createCategory("race-cat");
    const results = await Promise.allSettled([
      createChannel(asActor(u), input(cat.id, "race_a")),
      createChannel(asActor(u), input(cat.id, "race_b")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().channel.count({ where: { ownerId: u.id } })).toBe(1);
  });

  it("requires a verified email and a valid active category; reports taken handles", async () => {
    const unverified = await createUser({ emailVerified: false });
    const cat = await createCategory("v-cat");
    await expect(createChannel(asActor(unverified), input(cat.id))).rejects.toMatchObject({ code: "FORBIDDEN" });
    const u = await createUser();
    await expect(createChannel(asActor(u), input("missing-category"))).rejects.toMatchObject({ code: "VALIDATION" });
    const o = await createUser();
    await createChannelRow(o.id, "dupe_handle");
    await expect(createChannel(asActor(u), input(cat.id, "dupe_handle"))).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
