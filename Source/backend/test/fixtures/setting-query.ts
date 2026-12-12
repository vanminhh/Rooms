// Database edge for service tests; actual SQL is also exercised against embedded PostgreSQL.
export async function fixtureSettingQuery(db: any, sql: TemplateStringsArray, ...args: unknown[]): Promise<any[] | null> {
  const statement = sql.join('?');
  if (statement.includes('AS choices ORDER BY priority')) {
    const [buildingId, key] = args;
    const local = await db.buildingSetting.findUnique({ where: { buildingId_key: { buildingId, key } }, select: { value: true } });
    const row = local ?? await db.setting.findUnique({ where: { key }, select: { value: true } });
    return row ? [{ value: row.value }] : [];
  }
  if (statement.includes('AS "hasOverride"')) {
    const [buildingId] = args;
    return Promise.all(['bank_account', 'contract_template', 'default_contact'].map(async key => {
      const local = await db.buildingSetting.findUnique({ where: { buildingId_key: { buildingId, key } }, select: { value: true } });
      const row = local ?? await db.setting.findUnique({ where: { key }, select: { value: true } });
      return { key, hasOverride: !!local, value: row?.value ?? null };
    }));
  }
  return null;
}
