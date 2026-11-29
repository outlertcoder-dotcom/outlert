/**
 * Platform settings an owner may change in /admin/settings. Each is an integer
 * with hard bounds, so a typo can't switch moderation off. Others (ranking
 * weights) stay code-reviewed in seed-data.ts.
 */
export type EditableSetting = { key: string; group: string; label: string; help: string; min: number; max: number; unit?: string };

export const EDITABLE_SETTINGS: EditableSetting[] = [
  { key: "moderation.newChannelApprovalsRequired", group: "Moderation", label: "Reviewed deals for new channels", help: "How many deals from a new channel are checked by the team before it can publish straight away.", min: 1, max: 20, unit: "deals" },
  { key: "moderation.autoHideReportThreshold", group: "Moderation", label: "Reports before a deal is hidden", help: "Different members reporting a live deal from a new or restricted channel hides it until reviewed.", min: 2, max: 50, unit: "reports" },
  { key: "risk.suspiciousDiscountPercent", group: "Moderation", label: "Discount warning from", help: "Sellers see a warning and the deal gets a risk note at this discount.", min: 30, max: 95, unit: "%" },
  { key: "risk.extremeDiscountPercent", group: "Moderation", label: "Discount review from", help: "Deals with at least this discount always go to review.", min: 40, max: 99, unit: "%" },
  { key: "appeals.windowDays", group: "Moderation", label: "Appeal window", help: "How long members have to appeal a decision.", min: 7, max: 180, unit: "days" },
  { key: "deals.minDiscountPercent", group: "Deals", label: "Minimum discount to publish", help: "Price-drop and percent-off deals need at least this much off to go live. Drafts can be saved below it. 0 turns the rule off.", min: 0, max: 90, unit: "%" },
  { key: "channels.maxPerUser", group: "Channels", label: "Channels per member", help: "How many channels one account may own.", min: 1, max: 10, unit: "channels" },
  { key: "analytics.rawRetentionDays", group: "Data retention", label: "Keep detailed activity for", help: "Daily totals are kept for good; detailed events are deleted after this.", min: 30, max: 400, unit: "days" },
  { key: "notifications.retentionDays", group: "Data retention", label: "Keep notifications for", help: "Older notifications are deleted.", min: 30, max: 730, unit: "days" },
];

export function validateSetting(key: string, raw: unknown): { ok: true; value: number } | { ok: false; message: string } {
  const def = EDITABLE_SETTINGS.find((s) => s.key === key);
  if (!def) return { ok: false, message: "This setting can't be changed here." };
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(n)) return { ok: false, message: "Enter a whole number." };
  if (n < def.min || n > def.max) return { ok: false, message: `Enter a number from ${def.min} to ${def.max}.` };
  return { ok: true, value: n };
}
