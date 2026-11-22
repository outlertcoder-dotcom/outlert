import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { normalizeHandle } from "@/lib/slug";
import type { createChannelSchema } from "@/lib/validation/channel";
import type { z } from "zod";
import { canCreateChannel, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";
import { notify } from "@/server/modules/notifications/service";
import { geocodeAddress } from "@/server/modules/geo/service";
import { getSetting } from "@/server/modules/settings/service";

export type HandleCheck = { available: boolean; handle: string | null; reason?: "INVALID" | "TAKEN" };

/** Case-insensitive handle availability (handles are stored lowercase). */
export async function checkHandle(raw: string): Promise<HandleCheck> {
  const handle = normalizeHandle(raw);
  if (!handle) return { available: false, handle: null, reason: "INVALID" };
  const [exists, alias] = await Promise.all([
    db.channel.findUnique({ where: { handle }, select: { id: true } }),
    db.channelHandleAlias.findUnique({ where: { handle }, select: { channelId: true } }),
  ]);
  return exists || alias ? { available: false, handle, reason: "TAKEN" } : { available: true, handle };
}

/**
 * Upgrade a member to a channel owner by creating their channel. The user keeps
 * the same id, credentials, saves and follows: a channel is a row they own.
 */
export async function createChannel(actor: Actor, input: z.output<typeof createChannelSchema>) {
  const maxPerUser = await getSetting<number>("channels.maxPerUser");
  // Coordinates power "deals near you"; unknown places simply stay un-mapped.
  const coords = await geocodeAddress({ postalCode: input.postalCode, city: input.city, region: input.region, countryCode: input.countryCode });

  const channel = await db
    .$transaction(
      async (tx) => {
        // Serialize per user so two tabs can't both create a channel.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`channel_create:${actor.id}`}))`;
        const existing = await tx.channel.count({ where: { ownerId: actor.id, deletedAt: null } });
        if (!canCreateChannel(actor, existing, maxPerUser)) {
          throw new AppError(
            existing >= maxPerUser ? "CONFLICT" : "FORBIDDEN",
            existing >= maxPerUser ? "You already have a channel." : undefined,
          );
        }
        // Old handles of other channels stay reserved (they redirect).
        if (await tx.channelHandleAlias.findUnique({ where: { handle: input.handle }, select: { handle: true } })) {
          throw new AppError("CONFLICT", "That handle is taken. Try another.", { fieldErrors: { handle: ["That handle is taken"] } });
        }
        const category = await tx.category.findFirst({
          where: { id: input.categoryId, isActive: true },
          select: { id: true },
        });
        if (!category)
          throw new AppError("VALIDATION", "Choose a category", { fieldErrors: { categoryId: ["Choose a category"] } });

        const address = await tx.address.create({
          data: {
            city: input.city,
            region: input.region || null,
            postalCode: input.postalCode ? input.postalCode.toUpperCase() : null,
            countryCode: input.countryCode,
            latitude: coords?.lat ?? null,
            longitude: coords?.lng ?? null,
          },
        });
        const created = await tx.channel.create({
          data: {
            ownerId: actor.id,
            handle: input.handle,
            name: input.name,
            kind: input.kind,
            categoryId: category.id,
            addressId: address.id,
          },
          select: { id: true, handle: true, name: true, kind: true },
        });
        await writeAudit(
          {
            actorId: actor.id,
            actorRole: actor.platformRole,
            action: "channel.create",
            entityType: "Channel",
            entityId: created.id,
            after: created,
          },
          tx,
        );
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    )
    .catch((e: unknown) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new AppError("CONFLICT", "That handle was just taken. Try another.", {
          fieldErrors: { handle: ["That handle is taken"] },
        });
      }
      throw e;
    });

  await notify({
    userId: actor.id,
    type: "SYSTEM_ANNOUNCEMENT",
    title: `Your channel @${channel.handle} is ready`,
    body: "Next, add a profile picture and cover, then publish your first deal.",
    href: "/business/setup",
    dedupeKey: `channel-created:${channel.id}`,
  });
  return channel;
}

/** The viewer's channel with location, for the upgrade/summary screen. */
export async function getOwnChannelSummary(ownerId: string) {
  return db.channel.findFirst({
    where: { ownerId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      handle: true,
      name: true,
      kind: true,
      status: true,
      trustLevel: true,
      verificationStatus: true,
      createdAt: true,
      category: { select: { name: true } },
      address: { select: { city: true, region: true, countryCode: true } },
    },
  });
}
