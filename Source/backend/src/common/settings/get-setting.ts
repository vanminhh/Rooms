import type { Prisma } from '@prisma/client';

export const OVERRIDABLE_KEYS = ['bank_account', 'contract_template', 'default_contact'] as const;
export type OverridableKey = typeof OVERRIDABLE_KEYS[number];

// All three cards read both layers in one snapshot.
export async function getBuildingSettingRows(db: Pick<Prisma.TransactionClient, '$queryRaw'>, buildingId: number) {
  return db.$queryRaw<{ key: OverridableKey; hasOverride: boolean; value: Prisma.JsonValue | null }[]>`
    SELECT keys.key, (local.building_id IS NOT NULL) AS "hasOverride",
      CASE WHEN local.building_id IS NOT NULL THEN local.value ELSE global.value END AS value
    FROM unnest(ARRAY['bank_account','contract_template','default_contact']::text[]) AS keys(key)
    LEFT JOIN building_settings AS local ON local.building_id = ${buildingId} AND local.key = keys.key
    LEFT JOIN settings AS global ON global.key = keys.key
  `;
}

// BLD-09: a missing override inherits the global value, including within a transaction.
export async function getSetting(db: Pick<Prisma.TransactionClient, 'setting' | '$queryRaw'>,
  key: OverridableKey, buildingId?: number | null): Promise<Prisma.JsonValue | undefined> {
  if (buildingId != null) {
    // One statement keeps override and fallback in the same PostgreSQL snapshot.
    const rows = await db.$queryRaw<{ value: Prisma.JsonValue }[]>`
      SELECT value FROM (
        SELECT value, 0 AS priority FROM building_settings WHERE building_id = ${buildingId} AND key = ${key}
        UNION ALL
        SELECT value, 1 AS priority FROM settings WHERE key = ${key}
      ) AS choices ORDER BY priority LIMIT 1
    `;
    return rows[0]?.value;
  }
  return (await db.setting.findUnique({ where: { key }, select: { value: true } }))?.value;
}
