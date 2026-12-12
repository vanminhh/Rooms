import assert from 'node:assert/strict';
import test from 'node:test';
import { backfill, LEGACY_BUILDINGS, preparePhotos, validateExisting } from './backfill-building-locations.mjs';

function fixture() {
  const rows = LEGACY_BUILDINGS.map((item, index) => ({ id: index + 1, code: item.code,
    latitude: null, longitude: null, photoAssetId: null, photoPublicId: null, photoUrl: null }));
  let writes = 0;
  const db = {
    $queryRaw: async () => rows.map(row => ({ ...row })),
    $transaction: async work => {
      const before = structuredClone(rows);
      try { return await work({
        $queryRaw: async () => rows.map(row => ({ ...row })),
        $executeRaw: async ({ values }) => {
          const [latitude, longitude, photoAssetId, photoPublicId, photoUrl, id] = values;
          Object.assign(rows.find(row => row.id === id), { latitude, longitude, photoAssetId, photoPublicId, photoUrl });
          writes++;
        },
      }); } catch (error) { rows.splice(0, rows.length, ...before); throw error; }
    },
  };
  return { db, rows, get writes() { return writes; } };
}

test('D-61/BE-MB-18: verifies the five exterior files and six-decimal coordinates offline', async () => {
  const photos = await preparePhotos();
  assert.deepEqual(photos.map(({ code, latitude, longitude }) => [code, latitude, longitude]), [
    ['CG01', '21.034883', '105.787744'], ['DD01', '21.011759', '105.823748'],
    ['HM01', '20.980151', '105.841863'], ['HD01', '20.974106', '105.776246'],
    ['TX01', '20.996897', '105.808322'],
  ]);
  assert.ok(photos.every(photo => photo.bytes.length > 0 && photo.publicId.startsWith('buildings/legacy-')));
});

test('BE-MB-18: refuses missing buildings and partially populated positions or photos', () => {
  const f = fixture();
  assert.throws(() => validateExisting(f.rows.slice(1)), /five expected building codes/);
  f.rows[0].latitude = '21.000000';
  assert.throws(() => validateExisting(f.rows), /Incomplete existing location/);
  f.rows[0].latitude = null;
  f.rows[1].photoUrl = 'https://example.test/a.jpg';
  assert.throws(() => validateExisting(f.rows), /Incomplete existing location or photo/);
});

test('BE-MB-18: a second backfill has no writes or uploads and preserves an existing position and photo', async () => {
  const photos = await preparePhotos();
  const f = fixture();
  Object.assign(f.rows[0], { latitude: '21.100000', longitude: '105.100000', photoAssetId: 'manual',
    photoPublicId: 'buildings/manual', photoUrl: 'https://example.test/manual.jpg' });
  const originalFetch = globalThis.fetch;
  let uploads = 0;
  globalThis.fetch = async (_url, options) => {
    uploads++;
    const publicId = `${options.body.get('folder')}/${options.body.get('public_id')}`;
    return { ok: true, json: async () => ({ asset_id: `asset-${uploads}`, public_id: publicId,
      asset_folder: 'buildings', resource_type: 'image', type: 'upload', format: 'jpg', version: 1 }) };
  };
  try {
    const config = { cloudName: 'rooms-test', apiKey: 'test-key', apiSecret: 'test-secret' };
    assert.equal(await backfill(f.db, config, photos), 4);
    assert.equal(uploads, 4);
    assert.equal(f.rows[0].latitude, '21.100000');
    assert.equal(f.rows[0].photoAssetId, 'manual');
    const after = structuredClone(f.rows);
    assert.equal(await backfill(f.db, config, photos), 0);
    assert.equal(uploads, 4);
    assert.equal(f.writes, 4);
    assert.deepEqual(f.rows, after);
  } finally { globalThis.fetch = originalFetch; }
});

test('BE-MB-18: coordinates can be filled without Cloudinary when all photos already exist', async () => {
  const photos = await preparePhotos();
  const f = fixture();
  for (const row of f.rows) Object.assign(row, { photoAssetId: `asset-${row.code}`,
    photoPublicId: `buildings/${row.code}`, photoUrl: `https://example.test/${row.code}.jpg` });
  assert.equal(await backfill(f.db, null, photos), 5);
  assert.equal(f.writes, 5);
  assert.ok(f.rows.every(row => row.latitude !== null && row.longitude !== null));
});

test('BE-MB-18: a missing photo requires Cloudinary configuration before writing coordinates', async () => {
  const photos = await preparePhotos();
  const f = fixture();
  await assert.rejects(backfill(f.db, null, photos), /CLOUDINARY_URL is missing or invalid/);
  assert.equal(f.writes, 0);
});
