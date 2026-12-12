// Exercise both migration files against an in-memory PostgreSQL instance only.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { loadCheckSchema } from '../prisma/check-schema.mjs';
import { getBuildingSettingRows, getSetting } from '../src/common/settings/get-setting.ts';

test('BLD-09/BLD-12: migrations preserve an existing building and enforce new constraints', async () => {
  const db = new PGlite();
  try {
    await db.exec(loadCheckSchema('.', 'prisma').sql);
    // Recreate the pre-change shape in memory; no configured database is used.
    await db.exec(`DROP TABLE building_settings;
      ALTER TABLE buildings DROP COLUMN latitude, DROP COLUMN longitude, DROP COLUMN photo_url,
        DROP COLUMN photo_public_id, DROP COLUMN photo_asset_id;
      INSERT INTO buildings (id,code,name,address,district,ward,water_mode,updated_at)
      VALUES (1,'CG01','Existing','Address','District','Ward','PER_M3',now()),
             (2,'DD01','Second','Address','District','Ward','PER_M3',now());`);
    for (const directory of ['20261212000000_building_settings', '20261212010000_building_location_photo']) {
      await db.exec(await readFile(new URL(`../prisma/migrations/${directory}/migration.sql`, import.meta.url), 'utf8'));
    }
    const existing = await db.query('SELECT code, name, latitude, longitude, photo_url FROM buildings WHERE id=1');
    assert.deepEqual(existing.rows[0], { code: 'CG01', name: 'Existing', latitude: null, longitude: null, photo_url: null });
    await db.exec(`INSERT INTO building_settings (building_id,key,value,updated_at)
      VALUES (1,'bank_account','{"accountNo":"1234"}',now());
      INSERT INTO settings (key,value,updated_at) VALUES ('bank_account','{"accountNo":"9999"}',now());
      UPDATE buildings SET latitude=21.034883, longitude=105.787744, photo_asset_id='asset-1' WHERE id=1;`);
    const reader = {
      $queryRaw: async (strings, ...values) => {
        const sql = strings.reduce((text, part, index) => text + part + (index < values.length ? `$${index + 1}` : ''), '');
        return (await db.query(sql, values)).rows;
      },
      setting: { findUnique: async ({ where }) => (await db.query('SELECT value FROM settings WHERE key=$1', [where.key])).rows[0] ?? null },
    };
    assert.deepEqual(await getSetting(reader, 'bank_account', 1), { accountNo: '1234' });
    assert.deepEqual(await getSetting(reader, 'bank_account', 2), { accountNo: '9999' });
    assert.equal(await getSetting(reader, 'default_contact', 2), undefined);
    const cards = await getBuildingSettingRows(reader, 1);
    assert.deepEqual(cards.find(row => row.key === 'bank_account'), { key: 'bank_account', hasOverride: true, value: { accountNo: '1234' } });
    assert.deepEqual(cards.find(row => row.key === 'default_contact'), { key: 'default_contact', hasOverride: false, value: null });
    const inheritedCards = await getBuildingSettingRows(reader, 2);
    assert.deepEqual(inheritedCards.find(row => row.key === 'bank_account'), { key: 'bank_account', hasOverride: false, value: { accountNo: '9999' } });
    await db.exec("UPDATE building_settings SET value='null'::jsonb WHERE building_id=1 AND key='bank_account'");
    assert.equal(await getSetting(reader, 'bank_account', 1), null, 'JSON null is an override, not an absent row');
    assert.deepEqual((await getBuildingSettingRows(reader, 1)).find(row => row.key === 'bank_account'),
      { key: 'bank_account', hasOverride: true, value: null });
    await assert.rejects(db.exec('UPDATE buildings SET latitude=21 WHERE id=2'), /buildings_coords_pair/);
    await assert.rejects(db.exec('UPDATE buildings SET latitude=91, longitude=105 WHERE id=2'), /buildings_coords_range/);
    await assert.rejects(db.exec("UPDATE buildings SET photo_asset_id='asset-1' WHERE id=2"), /buildings_photo_asset_id_key/);
    await assert.rejects(db.exec("INSERT INTO building_settings (building_id,key,value,updated_at) VALUES (999,'bank_account','{}',now())"), /building_settings_building_id_fkey/);
  } finally { await db.close(); }
});
