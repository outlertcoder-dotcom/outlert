"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { runAction } from "@/server/actions";
import { requireUser } from "@/server/auth/guards";
import { enforceRateLimit } from "@/server/ratelimit";
import { getViewerLocation } from "@/server/modules/geo/viewer-location";
import { deleteSavedSearch, saveSearch, setAlerts } from "./saved-searches";
import { formatPlace } from "@/lib/geo";

const id = z.string().min(1).max(40);
function done<T>(v: T) {
  try {
    refresh();
  } catch {
    // no router scope
  }
  return v;
}

export async function saveSearchAction(input: unknown) {
  return runAction(z.object({ params: z.record(z.string().max(40), z.string().max(200)) }), input, async ({ params }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("search.save", actor.id);
    const { location } = await getViewerLocation();
    const label = location ? formatPlace(location) : null;
    return done(await saveSearch(actor.id, params, location ? { lat: location.lat, lng: location.lng, label } : null));
  });
}

export async function searchAlertsAction(input: unknown) {
  return runAction(z.object({ id, alerts: z.boolean() }), input, async ({ id, alerts }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("search.save", actor.id);
    return done(await setAlerts(actor.id, id, alerts));
  });
}

export async function deleteSavedSearchAction(input: unknown) {
  return runAction(z.object({ id }), input, async ({ id }) => {
    const { actor } = await requireUser();
    await enforceRateLimit("search.save", actor.id);
    return done(await deleteSavedSearch(actor.id, id));
  });
}
