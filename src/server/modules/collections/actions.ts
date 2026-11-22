"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { runAction } from "@/server/actions";
import { requireUser } from "@/server/auth/guards";
import { enforceRateLimit } from "@/server/ratelimit";
import { addToCollection, collectionsForDeal, createCollection, deleteCollection, removeFromCollection, updateCollection } from "./service";

const id = z.string().min(1).max(40);
const name = z.string().max(120);
const description = z.string().max(600).optional();

async function me() {
  const { actor } = await requireUser();
  await enforceRateLimit("collection.write", actor.id);
  return actor.id;
}
function done<T>(v: T) {
  try {
    refresh();
  } catch {
    // no router scope
  }
  return v;
}

export async function collectionsForDealAction(input: unknown) {
  return runAction(z.object({ dealId: id }), input, async ({ dealId }) => collectionsForDeal(await me(), dealId));
}
export async function createCollectionAction(input: unknown) {
  return runAction(z.object({ name, description, isPublic: z.boolean().optional(), dealId: id.optional() }), input, async (v) => done(await createCollection(await me(), v)));
}
export async function updateCollectionAction(input: unknown) {
  return runAction(z.object({ id, name, description: z.string().max(600).nullable().optional(), isPublic: z.boolean() }), input, async ({ id, ...v }) => done(await updateCollection(await me(), id, v)));
}
export async function deleteCollectionAction(input: unknown) {
  return runAction(z.object({ id }), input, async ({ id }) => done(await deleteCollection(await me(), id)));
}
export async function toggleInCollectionAction(input: unknown) {
  return runAction(z.object({ id, dealId: id, add: z.boolean() }), input, async ({ id, dealId, add }) => {
    const userId = await me();
    if (add) await addToCollection(userId, id, dealId);
    else await removeFromCollection(userId, id, dealId);
    return done({ ok: true });
  });
}
