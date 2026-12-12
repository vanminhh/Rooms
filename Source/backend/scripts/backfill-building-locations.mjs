// D-61 / BE-MB-18. Dry-run by default; --apply requires the owner's separate
// approval and the MB-6 migration to have been applied to the target database.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { deliveryUrl, INCOMING_TRANSFORMATION, parseCloudinaryUrl, signParams } from '../src/modules/files/cloudinary.ts';

// Six-decimal values are rounded from the !3d latitude / !2d longitude in the
// five owner-published map embeds. Kept here because the old FE catalog is removed.
export const LEGACY_BUILDINGS = [
  { code: 'CG01', latitude: '21.034883', longitude: '105.787744', slug: 'cau-giay' },
  { code: 'DD01', latitude: '21.011759', longitude: '105.823748', slug: 'dong-da' },
  { code: 'HM01', latitude: '20.980151', longitude: '105.841863', slug: 'hoang-mai' },
  { code: 'HD01', latitude: '20.974106', longitude: '105.776246', slug: 'ha-dong' },
  { code: 'TX01', latitude: '20.996897', longitude: '105.808322', slug: 'thanh-xuan' },
];

export async function preparePhotos() {
  return Promise.all(LEGACY_BUILDINGS.map(async building => {
    const file = new URL(`../../frontend/public/images/${building.slug}/exterior.jpg`, import.meta.url);
    const bytes = await readFile(file);
    if (bytes.length < 4 || bytes.length > 5 * 1024 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new Error(`Invalid exterior photo for ${building.code}.`);
    }
    const hash = createHash('sha256').update(bytes).digest('hex');
    return { ...building, bytes, publicId: `buildings/legacy-${building.code.toLowerCase()}-${hash.slice(0, 16)}` };
  }));
}

// Reject incomplete existing data; do not overwrite a position or photo that has
// already been set by an owner, including one changed during the upload.
export function validateExisting(rows) {
  if (rows.length !== LEGACY_BUILDINGS.length || LEGACY_BUILDINGS.some(target => !rows.some(row => row.code === target.code))) {
    throw new Error('The five expected building codes are not all present; no changes made.');
  }
  for (const row of rows) {
    const coords = [row.latitude, row.longitude].filter(value => value !== null).length;
    const photo = [row.photoAssetId, row.photoPublicId, row.photoUrl].filter(value => value !== null).length;
    if (![0, 2].includes(coords) || ![0, 3].includes(photo)) {
      throw new Error(`Incomplete existing location or photo for ${row.code}; no changes made.`);
    }
  }
}

async function readBuildings(db, lock = false) {
  return db.$queryRaw(Prisma.sql`
    SELECT id, code, latitude, longitude, photo_asset_id AS "photoAssetId",
           photo_public_id AS "photoPublicId", photo_url AS "photoUrl"
    FROM buildings WHERE code IN (${Prisma.join(LEGACY_BUILDINGS.map(item => item.code))})
    ORDER BY code ${lock ? Prisma.sql`FOR UPDATE` : Prisma.empty}
  `);
}

async function uploadPhoto(config, photo) {
  const name = photo.publicId.slice('buildings/'.length);
  const params = { folder: 'buildings', public_id: name, overwrite: 'false',
    timestamp: Math.floor(Date.now() / 1000), transformation: INCOMING_TRANSFORMATION, allowed_formats: 'jpg,png,webp' };
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, String(value));
  form.set('api_key', config.apiKey);
  form.set('signature', signParams(params, config.apiSecret));
  form.set('file', new Blob([photo.bytes], { type: 'image/jpeg' }), 'exterior.jpg');
  const base = `https://api.cloudinary.com/v1_1/${config.cloudName}`;
  const response = await fetch(`${base}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Cloudinary upload failed for ${photo.code} (HTTP ${response.status}).`);
  let asset = await response.json();
  if (asset.existing) {
    const auth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64');
    const existing = await fetch(`${base}/resources/image/upload/${encodeURIComponent(photo.publicId)}`, {
      headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(30_000),
    });
    if (!existing.ok) throw new Error(`Cloudinary lookup failed for ${photo.code} (HTTP ${existing.status}).`);
    asset = await existing.json();
  }
  if (asset.public_id !== photo.publicId || typeof asset.asset_id !== 'string' || !asset.asset_id ||
      asset.resource_type !== 'image' || asset.type !== 'upload' || asset.format !== 'jpg' ||
      !Number.isInteger(asset.version) || asset.version < 1 ||
      (asset.asset_folder !== undefined && asset.asset_folder !== 'buildings')) {
    throw new Error(`Unexpected Cloudinary metadata for ${photo.code}.`);
  }
  return { assetId: asset.asset_id, publicId: photo.publicId,
    url: deliveryUrl(config.cloudName, photo.publicId, asset.version, 'jpg') };
}

export async function backfill(db, config, photos) {
  const initial = await readBuildings(db);
  validateExisting(initial);
  if (initial.some(row => row.photoAssetId === null) && !config) throw new Error('CLOUDINARY_URL is missing or invalid.');
  const uploads = new Map();
  for (const photo of photos) {
    if (initial.find(row => row.code === photo.code).photoAssetId === null) {
      uploads.set(photo.code, await uploadPhoto(config, photo));
    }
  }

  return db.$transaction(async tx => {
    const current = await readBuildings(tx, true);
    validateExisting(current);
    let changed = 0;
    for (const target of photos) {
      const row = current.find(item => item.code === target.code);
      const coordsMissing = row.latitude === null;
      const photoMissing = row.photoAssetId === null;
      if (!coordsMissing && !photoMissing) continue;
      const upload = uploads.get(target.code);
      if (photoMissing && !upload) throw new Error(`Photo changed during backfill for ${target.code}; retry.`);
      await tx.$executeRaw(Prisma.sql`
        UPDATE buildings SET
          latitude = ${coordsMissing ? target.latitude : row.latitude}::numeric,
          longitude = ${coordsMissing ? target.longitude : row.longitude}::numeric,
          photo_asset_id = ${photoMissing ? upload.assetId : row.photoAssetId},
          photo_public_id = ${photoMissing ? upload.publicId : row.photoPublicId},
          photo_url = ${photoMissing ? upload.url : row.photoUrl}, updated_at = now()
        WHERE id = ${row.id}
      `);
      changed++;
    }
    return changed;
  }, { timeout: 30_000 });
}

async function main() {
  if (process.argv.slice(2).some(arg => arg !== '--apply')) throw new Error('Only --apply is supported.');
  const photos = await preparePhotos();
  console.log(JSON.stringify({ mode: process.argv.includes('--apply') ? 'apply' : 'dry-run',
    buildings: photos.map(({ code, latitude, longitude, slug }) => ({ code, latitude, longitude, photo: `${slug}/exterior.jpg` })) }));
  if (!process.argv.includes('--apply')) return;
  const config = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const db = new PrismaClient();
  try { console.log(`Buildings updated: ${await backfill(db, config, photos)}.`); }
  finally { await db.$disconnect(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { await main(); }
  catch (error) {
    console.error(error.name?.startsWith('Prisma') ? `Database unavailable or rejected operation (${error.code ?? error.name}).` : error.message);
    process.exitCode = 1;
  }
}
