import "server-only";
import { textSignals, type RiskInput, type RiskSignal } from "@/lib/deals/risk";
import { db, type Tx } from "@/server/db/client";
import { getSetting } from "@/server/modules/settings/service";

/** All automated checks for a deal: pure text/price checks + history-based ones. */
export async function collectSignals(
  deal: RiskInput & { id?: string; channelId: string; outboundHost: string | null; createdAt?: Date },
  client: typeof db | Tx = db,
  now = new Date(),
): Promise<RiskSignal[]> {
  const [suspicious, extreme] = await Promise.all([getSetting<number>("risk.suspiciousDiscountPercent", client), getSetting<number>("risk.extremeDiscountPercent", client)]);
  const signals = textSignals(deal, { suspicious, extreme });

  const [hostRemovals, duplicates, recentCount] = await Promise.all([
    deal.outboundHost ? client.deal.count({ where: { outboundHost: deal.outboundHost, status: "REMOVED" } }) : Promise.resolve(0),
    client.deal.count({
      where: {
        channelId: deal.channelId,
        id: deal.id ? { not: deal.id } : undefined,
        deletedAt: null,
        status: { in: ["PUBLISHED", "PENDING_REVIEW", "PAUSED"] },
        title: { equals: deal.title, mode: "insensitive" },
      },
    }),
    client.deal.count({ where: { channelId: deal.channelId, firstPublishedAt: { gte: new Date(now.getTime() - 86_400_000) } } }),
  ]);
  if (hostRemovals >= 2) signals.push({ code: "OUTBOUND_HOST_FLAGGED", severity: "HIGH", details: { host: deal.outboundHost, removals: hostRemovals } });
  else if (hostRemovals === 1) signals.push({ code: "OUTBOUND_HOST_PRIOR_REMOVAL", severity: "WARN", details: { host: deal.outboundHost } });
  if (duplicates > 0) signals.push({ code: "DUPLICATE_TITLE", severity: "WARN" });
  if (recentCount >= 15) signals.push({ code: "POSTING_VELOCITY", severity: "WARN", details: { last24h: recentCount } });
  return signals;
}

/** Replace a deal's open signals with the current ones. */
export async function storeSignals(dealId: string, signals: RiskSignal[], tx: Tx | typeof db = db) {
  await tx.dealRiskSignal.updateMany({ where: { dealId, clearedAt: null }, data: { clearedAt: new Date() } });
  if (signals.length) {
    await tx.dealRiskSignal.createMany({ data: signals.map((s) => ({ dealId, code: s.code, severity: s.severity, details: s.details as object | undefined })) });
  }
}
