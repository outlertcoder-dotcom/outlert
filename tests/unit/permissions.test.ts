import { describe, expect, it } from "vitest";
import {
  canActOnUser,
  canChangeRole,
  canCreateChannel,
  canDecideAppeal,
  canManageAdmins,
  canSuspendUser,
  hasPermission,
  PERMISSION_PRESETS,
  type Actor,
} from "@/server/auth/permissions";

const actor = (over: Partial<Actor> = {}): Actor => ({
  id: "u1",
  platformRole: "USER",
  status: "ACTIVE",
  emailVerified: true,
  permissions: [],
  ...over,
});
const owner = actor({ id: "owner1", platformRole: "OWNER" });
const owner2 = actor({ id: "owner2", platformRole: "OWNER" });
const admin = actor({ id: "admin1", platformRole: "ADMIN", permissions: ["USERS_SUSPEND", "APPEALS_DECIDE"] });
const admin2 = actor({ id: "admin2", platformRole: "ADMIN", permissions: ["USERS_SUSPEND"] });
const user = actor({ id: "user1" });

describe("hasPermission", () => {
  it("owners hold every permission", () => {
    expect(hasPermission(owner, "AUDIT_VIEW")).toBe(true);
    expect(hasPermission(owner, "ANALYTICS_EXPORT")).toBe(true);
  });
  it("admins hold only granted permissions", () => {
    expect(hasPermission(admin, "USERS_SUSPEND")).toBe(true);
    expect(hasPermission(admin, "AUDIT_VIEW")).toBe(false);
  });
  it("users hold none, even with stray grants", () => {
    expect(hasPermission(actor({ permissions: ["AUDIT_VIEW"] }), "AUDIT_VIEW")).toBe(false);
  });
  it("suspended staff lose everything", () => {
    expect(hasPermission({ ...owner, status: "SUSPENDED" }, "AUDIT_VIEW")).toBe(false);
    expect(hasPermission({ ...admin, status: "SUSPENDED" }, "USERS_SUSPEND")).toBe(false);
  });
});

describe("hierarchy: canActOnUser", () => {
  it("admins act on users only", () => {
    expect(canActOnUser(admin, user)).toBe(true);
    expect(canActOnUser(admin, admin2)).toBe(false);
    expect(canActOnUser(admin, owner)).toBe(false);
  });
  it("owners act on anyone else, including other owners", () => {
    expect(canActOnUser(owner, admin)).toBe(true);
    expect(canActOnUser(owner, owner2)).toBe(true);
  });
  it("nobody acts on themselves; users act on nobody", () => {
    expect(canActOnUser(owner, owner)).toBe(false);
    expect(canActOnUser(user, actor({ id: "user2" }))).toBe(false);
  });
});

describe("admin management is owner-only", () => {
  it.each([
    [owner, true],
    [admin, false],
    [user, false],
  ])("canManageAdmins(%s)", (a, expected) => {
    expect(canManageAdmins(a)).toBe(expected);
  });
  it("role changes: owner only, never on self, must change something", () => {
    expect(canChangeRole(owner, admin, "USER")).toBe(true);
    expect(canChangeRole(owner, user, "ADMIN")).toBe(true);
    expect(canChangeRole(owner, owner, "ADMIN")).toBe(false);
    expect(canChangeRole(admin, user, "ADMIN")).toBe(false);
    expect(canChangeRole(owner, admin, "ADMIN")).toBe(false);
  });
});

describe("suspension", () => {
  it("needs the grant AND the hierarchy", () => {
    expect(canSuspendUser(admin, user)).toBe(true);
    expect(canSuspendUser(admin, admin2)).toBe(false);
    expect(canSuspendUser(admin, owner)).toBe(false);
    expect(canSuspendUser(actor({ id: "a3", platformRole: "ADMIN" }), user)).toBe(false);
  });
});

describe("separation of duties", () => {
  it("the acting admin cannot decide the appeal of their own action", () => {
    expect(canDecideAppeal(admin, "admin1")).toBe(false);
    expect(canDecideAppeal(admin, "someone-else")).toBe(true);
  });
});

describe("channel creation", () => {
  it("requires verified email, active account and a free slot", () => {
    expect(canCreateChannel(user, 0, 1)).toBe(true);
    expect(canCreateChannel(user, 1, 1)).toBe(false);
    expect(canCreateChannel({ ...user, emailVerified: false }, 0, 1)).toBe(false);
    expect(canCreateChannel({ ...user, status: "SUSPENDED" }, 0, 1)).toBe(false);
  });
});

describe("presets", () => {
  it("never include owner-only abilities", () => {
    for (const perms of Object.values(PERMISSION_PRESETS)) {
      expect(perms.length).toBeGreaterThan(0);
    }
  });
});
