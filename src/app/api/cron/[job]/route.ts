import { timingSafeEqual } from "node:crypto";
import { connection, NextResponse } from "next/server";
import { serverEnv } from "@/server/env";
import { recomputeTrending } from "@/server/modules/analytics/trending";
import { pruneRawEvents, rollupRecent } from "@/server/modules/analytics/rollup";
import { refreshInferredInterests } from "@/server/modules/discovery/recommend";
import { runSearchAlerts } from "@/server/modules/discovery/saved-searches";
import { expireSuspensions } from "@/server/modules/trust/enforcement";
import { pruneVerificationDocs } from "@/server/modules/trust/verification";
import { expireDeals, savedDealReminders } from "@/server/modules/deals/jobs";
import { getSetting } from "@/server/modules/settings/service";
import { pruneUploads } from "@/server/modules/media/service";
import { pruneOld } from "@/server/modules/notifications/service";
import { remindStaleReviews } from "@/server/modules/moderation/alerts";

/**
 * Scheduled jobs (vercel.json "crons"). Vercel sends `Authorization: Bearer $CRON_SECRET`.
 * Jobs are idempotent: running one twice is harmless.
 */
const JOBS: Record<string, () => Promise<unknown>> = {
  trending: () => recomputeTrending(),
  "prune-notifications": () => pruneOld(180),
  "prune-uploads": () => pruneUploads(),
  "expire-deals": () => expireDeals(),
  "deal-reminders": () => savedDealReminders(),
  "rollup-stats": () => rollupRecent(),
  "expire-suspensions": () => expireSuspensions(),
  "search-alerts": () => runSearchAlerts(),
  "infer-interests": () => refreshInferredInterests(),
  "prune-verification-docs": () => pruneVerificationDocs(),
  "review-reminders": () => remindStaleReviews(),
  "prune-events": async () => pruneRawEvents(await getSetting<number>("analytics.rawRetentionDays")),
};

function authorized(request: Request): boolean {
  const secret = serverEnv().CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(request: Request, ctx: RouteContext<"/api/cron/[job]">) {
  await connection();
  const { job } = await ctx.params;
  const run = JOBS[job];
  if (!run) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!authorized(request)) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const started = Date.now();
  const result = await run();
  return NextResponse.json({ job, ok: true, result: typeof result === "number" ? result : undefined, ms: Date.now() - started });
}
