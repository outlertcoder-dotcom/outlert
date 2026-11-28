"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { channelContactSchema, channelLocationSchema, channelProfileSchema, createChannelSchema } from "@/lib/validation/channel";
import { runAction } from "@/server/actions";
import { requireChannelOwner, requireUser } from "@/server/auth/guards";
import { clientIp } from "@/server/http";
import { checkHandle, createChannel } from "@/server/modules/channels/service";
import { enforceRateLimit } from "@/server/ratelimit";
import { changeHandle, setChannelImage, updateChannelContact, updateChannelLocation, updateChannelProfile } from "./manage";
import { revealChannelContact, setFollow, setLike } from "./public";

export async function checkHandleAction(input: unknown) {
  return runAction(z.object({ handle: z.string().max(40) }), input, async ({ handle }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("handle.check", actor.id);
    return checkHandle(handle);
  });
}

export async function createChannelAction(input: unknown) {
  return runAction(createChannelSchema, input, async (data) => {
    const { actor } = await requireUser();
    await enforceRateLimit("channel.create", actor.id);
    return createChannel(actor, data);
  });
}

/* ---------------- Phase 5: management, follow ---------------- */


export async function updateChannelProfileAction(input: unknown) {
  return runAction(channelProfileSchema, input, async (data) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("account.update", actor.id);
    const r = await updateChannelProfile(actor, channel.id, data);
    refresh();
    return r;
  });
}

export async function updateChannelContactAction(input: unknown) {
  return runAction(channelContactSchema, input, async (data) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("account.update", actor.id);
    const r = await updateChannelContact(actor, channel.id, data);
    refresh();
    return r;
  });
}

export async function updateChannelLocationAction(input: unknown) {
  return runAction(channelLocationSchema, input, async (data) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("account.update", actor.id);
    const r = await updateChannelLocation(actor, channel.id, data);
    refresh();
    return r;
  });
}

export async function setChannelImageAction(input: unknown) {
  return runAction(z.object({ which: z.enum(["avatar", "cover"]), assetId: z.string().min(1).max(40).nullable() }), input, async ({ which, assetId }) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("account.update", actor.id);
    const r = await setChannelImage(actor, channel.id, which, assetId);
    refresh();
    return r;
  });
}

export async function changeHandleAction(input: unknown) {
  return runAction(z.object({ handle: z.string().max(40) }), input, async ({ handle }) => {
    const { actor, channel } = await requireChannelOwner();
    await enforceRateLimit("handle.check", actor.id);
    const r = await changeHandle(actor, channel.id, handle);
    refresh();
    return r;
  });
}

export async function setFollowAction(input: unknown) {
  return runAction(z.object({ channelId: z.string().min(1).max(40), follow: z.boolean() }), input, async ({ channelId, follow }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("follow.toggle", actor.id);
    return setFollow(actor.id, channelId, follow, new Headers(await headers()));
  });
}

export async function setLikeAction(input: unknown) {
  return runAction(z.object({ channelId: z.string().min(1).max(40), like: z.boolean() }), input, async ({ channelId, like }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("like.toggle", actor.id);
    return setLike(actor.id, channelId, like);
  });
}

export async function revealChannelContactAction(input: unknown) {
  return runAction(z.object({ handle: z.string().min(3).max(30) }), input, async ({ handle }) => {
    const h = await headers();
    await enforceRateLimit("deal.contact", clientIp(new Request("http://x", { headers: h })));
    return revealChannelContact(handle);
  });
}
