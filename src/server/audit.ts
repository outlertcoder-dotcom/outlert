import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { PlatformRole } from "@/generated/prisma/enums";
import { db, type Tx } from "@/server/db/client";

/**
 * Append-only audit trail for sensitive actions. Always call INSIDE the same
 * transaction as the change it records, so either both persist or neither does.
 * The table rejects UPDATE/DELETE at the database level (trigger).
 */
export type AuditEntry = {
  actorId: string | null;
  actorRole?: PlatformRole | null;
  action: string; // dotted verb: "admin.grant", "deal.remove", "user.suspend", "settings.update"
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

export function hashIp(ip: string): string {
  // Salted with the auth secret so hashes can't be reversed with a rainbow table.
  return createHash("sha256")
    .update(`${process.env.BETTER_AUTH_SECRET ?? ""}:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

const toJson = (v: unknown) =>
  v === undefined ? undefined : v === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

export async function writeAudit(entry: AuditEntry, client: typeof db | Tx = db) {
  await client.auditLog.create({
    data: {
      actorId: entry.actorId,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before: toJson(entry.before),
      after: toJson(entry.after),
      ipHash: entry.ip ? hashIp(entry.ip) : null,
      userAgent: entry.userAgent?.slice(0, 300) ?? null,
      requestId: entry.requestId ?? null,
    },
  });
}
