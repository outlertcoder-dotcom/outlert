import "server-only";
import { AppError } from "@/lib/errors";
import { EDITABLE_SETTINGS, validateSetting } from "@/lib/settings-registry";
import { writeAudit } from "@/server/audit";
import { db, type Tx } from "@/server/db/client";
import { PLATFORM_SETTING_DEFAULTS } from "../../../../prisma/seed-data";

/** Read a platform setting with its seeded default as the fallback. */
export async function getSetting<T>(
  key: keyof typeof PLATFORM_SETTING_DEFAULTS & string,
  client: typeof db | Tx = db,
): Promise<T> {
  const row = await client.platformSetting.findUnique({ where: { key } });
  return (row?.value ?? PLATFORM_SETTING_DEFAULTS[key]) as T;
}

/** Owner-editable settings with their current values (see src/lib/settings-registry.ts). */
export async function editableSettings() {
  const rows = await db.platformSetting.findMany({ where: { key: { in: EDITABLE_SETTINGS.map((s) => s.key) } }, select: { key: true, value: true, updatedAt: true } });
  const by = new Map(rows.map((r) => [r.key, r]));
  return EDITABLE_SETTINGS.map((s) => ({ ...s, value: Number(by.get(s.key)?.value ?? PLATFORM_SETTING_DEFAULTS[s.key]), defaultValue: Number(PLATFORM_SETTING_DEFAULTS[s.key]), updatedAt: by.get(s.key)?.updatedAt.toISOString() ?? null }));
}

export async function updateSetting(actorId: string, actorRole: "OWNER", key: string, raw: unknown) {
  const v = validateSetting(key, raw);
  if (!v.ok) throw new AppError("VALIDATION", v.message, { fieldErrors: { value: [v.message] } });
  if (key === "risk.suspiciousDiscountPercent" || key === "risk.extremeDiscountPercent") {
    const other = key === "risk.suspiciousDiscountPercent" ? "risk.extremeDiscountPercent" : "risk.suspiciousDiscountPercent";
    const o = await getSetting<number>(other);
    if (key === "risk.suspiciousDiscountPercent" ? v.value >= o : v.value <= o) throw new AppError("VALIDATION", "The warning must start below the review threshold.", { fieldErrors: { value: ["The warning must start below the review threshold."] } });
  }
  const before = await getSetting<unknown>(key as keyof typeof PLATFORM_SETTING_DEFAULTS & string);
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { key }, create: { key, value: v.value, updatedById: actorId }, update: { value: v.value, updatedById: actorId } });
    await writeAudit({ actorId, actorRole, action: "settings.update", entityType: "PlatformSetting", entityId: key, before: { value: before }, after: { value: v.value } }, tx);
  });
}
