import { beforeEach, describe, expect, it } from "vitest";
import { devOutbox } from "@/server/mail/client";
import {
  getPreference,
  listForUser,
  listPreferences,
  markAllRead,
  markRead,
  notify,
  notifyMany,
  setPreference,
  unreadCount,
} from "@/server/modules/notifications/service";
import { createUser, db, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
  devOutbox.length = 0;
});

describe("in-app notifications", () => {
  it("creates, lists newest-first and counts unread", async () => {
    const u = await createUser();
    await notify({ userId: u.id, type: "NEW_FOLLOWER", title: "First" });
    await notify({ userId: u.id, type: "NEW_FOLLOWER", title: "Second" });
    const { items } = await listForUser(u.id);
    expect(items.map((i) => i.title)).toEqual(["Second", "First"]);
    expect(await unreadCount(u.id)).toBe(2);
  });

  it("is idempotent with a dedupe key", async () => {
    const u = await createUser();
    const a = await notify({
      userId: u.id,
      type: "SAVED_DEAL_EXPIRING",
      title: "Ends soon",
      dedupeKey: "expiring:d1:2026-11-20",
    });
    const b = await notify({
      userId: u.id,
      type: "SAVED_DEAL_EXPIRING",
      title: "Ends soon",
      dedupeKey: "expiring:d1:2026-11-20",
    });
    expect(a).not.toBeNull();
    expect(b).toBeNull();
    expect(await db().notification.count({ where: { userId: u.id } })).toBe(1);
  });

  it("respects a user's in-app opt-out", async () => {
    const u = await createUser();
    await setPreference(u.id, "INTEREST_MATCH", { inApp: false });
    expect(await notify({ userId: u.id, type: "INTEREST_MATCH", title: "Deals for you" })).toBeNull();
    expect(await unreadCount(u.id)).toBe(0);
  });

  it("cannot turn off security alerts in-app", async () => {
    const u = await createUser();
    await expect(setPreference(u.id, "SECURITY_ALERT", { inApp: false })).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await getPreference(u.id, "SECURITY_ALERT")).inApp).toBe(true);
  });

  it("sends email through the mail layer when the type defaults to email", async () => {
    const u = await createUser({ email: "seller@example.com" });
    await notify({ userId: u.id, type: "DEAL_APPROVED", title: "Your deal is live", href: "/deals/abc-12345678" });
    expect(devOutbox).toHaveLength(1);
    expect(devOutbox[0]?.to).toEqual(["seller@example.com"]);
    expect(devOutbox[0]?.text).toContain("http://localhost:3000/deals/abc-12345678");
  });

  it("does not email unverified users", async () => {
    const u = await createUser({ emailVerified: false });
    await notify({ userId: u.id, type: "DEAL_APPROVED", title: "Your deal is live" });
    expect(devOutbox).toHaveLength(0);
  });

  it("does not email from inside a transaction (avoids emailing rolled-back work)", async () => {
    const u = await createUser();
    await db().$transaction(async (tx) => {
      await notify({ userId: u.id, type: "DEAL_APPROVED", title: "Inside tx" }, tx);
    });
    expect(devOutbox).toHaveLength(0);
    expect(await unreadCount(u.id)).toBe(1);
  });

  it("drops unsafe hrefs (open-redirect guard)", async () => {
    const u = await createUser();
    const n = await notify({ userId: u.id, type: "NEW_FOLLOWER", title: "x", href: "//evil.com/phish" });
    expect(n?.href).toBeNull();
  });

  it("marks only the caller's own notifications as read", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const a = await notify({ userId: alice.id, type: "NEW_FOLLOWER", title: "for alice" });
    const updated = await markRead(bob.id, [a!.id]);
    expect(updated).toBe(0);
    expect(await unreadCount(alice.id)).toBe(1);
    expect(await markRead(alice.id, [a!.id])).toBe(1);
    expect(await unreadCount(alice.id)).toBe(0);
  });

  it("marks all read and paginates with a cursor", async () => {
    const u = await createUser();
    for (let i = 0; i < 25; i++) await notify({ userId: u.id, type: "NEW_FOLLOWER", title: `n${i}` });
    const p1 = await listForUser(u.id, { limit: 10 });
    const p2 = await listForUser(u.id, { limit: 10, cursor: p1.nextCursor! });
    const p3 = await listForUser(u.id, { limit: 10, cursor: p2.nextCursor! });
    expect([p1.items.length, p2.items.length, p3.items.length]).toEqual([10, 10, 5]);
    expect(p3.nextCursor).toBeNull();
    expect(new Set([...p1.items, ...p2.items, ...p3.items].map((i) => i.id)).size).toBe(25);
    expect(await markAllRead(u.id)).toBe(25);
  });

  it("fans out to many users", async () => {
    const users = await Promise.all([createUser(), createUser(), createUser()]);
    const delivered = await notifyMany(
      users.map((x) => x.id),
      { type: "NEW_DEAL_FROM_FOLLOWED", title: "New deal" },
    );
    expect(delivered).toBe(3);
  });

  it("lists every type with effective preferences", async () => {
    const u = await createUser();
    const prefs = await listPreferences(u.id);
    expect(prefs.length).toBeGreaterThanOrEqual(10);
    expect(prefs.find((p) => p.type === "SECURITY_ALERT")).toMatchObject({ inApp: true, lockedInApp: true });
  });
});
