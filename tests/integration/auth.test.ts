import { beforeEach, describe, expect, it } from "vitest";
import { getAuth } from "@/server/auth/auth";
import { devOutbox } from "@/server/mail/client";
import { db, resetDatabase } from "./helpers";

/** Better Auth wired to our database: the security properties we rely on. */
beforeEach(async () => {
  await resetDatabase();
  devOutbox.length = 0;
});

const auth = () => getAuth();
const body = (email: string, password = "a strong password 11") => ({ name: "Test Person", email, password });

describe("Better Auth integration", () => {
  it("sign-up stores a hashed password, sends verification, and blocks unverified sign-in", async () => {
    await auth().api.signUpEmail({ body: body("new@example.com") });
    const user = await db().user.findUniqueOrThrow({
      where: { email: "new@example.com" },
      include: { accounts: true },
    });
    expect(user.emailVerified).toBe(false);
    expect(user.platformRole).toBe("USER");
    expect(user.accounts[0]?.password).toBeTruthy();
    expect(user.accounts[0]?.password).not.toContain("a strong password");
    expect(devOutbox.some((m) => m.subject.startsWith("Confirm your email"))).toBe(true);

    await expect(
      auth().api.signInEmail({ body: { email: "new@example.com", password: "a strong password 11" } }),
    ).rejects.toMatchObject({
      body: { code: "EMAIL_NOT_VERIFIED" },
    });
  });

  it("does not reveal existing emails on sign-up and notifies the real owner", async () => {
    await auth().api.signUpEmail({ body: body("exists@example.com") });
    devOutbox.length = 0;
    const second = await auth().api.signUpEmail({ body: body("exists@example.com", "different password 22") });
    expect(second).toBeTruthy(); // looks like a normal success
    expect(await db().user.count({ where: { email: "exists@example.com" } })).toBe(1);
    expect(devOutbox.map((m) => m.subject)).toContain("You already have an account on Outlert");
  });

  it("clients cannot set privileged fields at sign-up (they are ignored or rejected)", async () => {
    await auth()
      .api.signUpEmail({
        body: {
          ...body("sneaky@example.com"),
          platformRole: "OWNER",
          emailVerified: true,
          twoFactorEnabled: true,
        } as never,
      })
      .catch(() => null);
    const u = await db().user.findUnique({ where: { email: "sneaky@example.com" } });
    if (u) expect(u).toMatchObject({ platformRole: "USER", emailVerified: false, twoFactorEnabled: false });
  });

  it("rejects too-short passwords", async () => {
    await expect(auth().api.signUpEmail({ body: body("short@example.com", "short") })).rejects.toMatchObject({
      body: { code: "PASSWORD_TOO_SHORT" },
    });
  });

  it("verified users sign in; suspended users cannot obtain a session", async () => {
    await auth().api.signUpEmail({ body: body("ok@example.com") });
    await db().user.update({ where: { email: "ok@example.com" }, data: { emailVerified: true } });
    const ok = await auth().api.signInEmail({ body: { email: "ok@example.com", password: "a strong password 11" } });
    expect(ok.token).toBeTruthy();

    await db().user.update({ where: { email: "ok@example.com" }, data: { status: "SUSPENDED" } });
    await expect(
      auth().api.signInEmail({ body: { email: "ok@example.com", password: "a strong password 11" } }),
    ).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
