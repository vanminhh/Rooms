import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { deliveryUrl, INCOMING_TRANSFORMATION, parseCloudinaryUrl, roomImageFolder, signParams } from '../src/modules/files/cloudinary.ts';

const root = String.raw`D:\Rooms-archive\image-Room`;
// In each gallery the first photo is a wide view. Indices refer to sorted archive filenames.
const buildings = [
  { code: 'HD01', id: 270, source: 'ảnh phòng hà đông', orders: [[3, 4, 2, 1], [5, 1, 4, 2, 3], [2, 1, 3, 4]] },
  { code: 'TX01', id: 271, source: 'ảnh phòng thanh xuân', orders: [[4, 3, 2, 1], [1, 3, 2], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]] },
];

async function readGalleries() {
  const galleries = [];
  const seen = new Set();
  for (const building of buildings) {
    for (const [index, order] of building.orders.entries()) {
      const roomCode = String(101 + index);
      const directory = path.join(root, building.source, 'ABCDE'[index]);
      const names = (await readdir(directory)).filter(name => /\.jpe?g$/i.test(name)).sort();
      if (names.length !== order.length) throw Error(`Archive changed: ${directory}`);
      const photos = [];
      for (const position of order) {
        const bytes = await readFile(path.join(directory, names[position - 1]));
        const hash = createHash('sha256').update(bytes).digest('hex');
        if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.length > 5 * 1024 * 1024 || seen.has(hash)) {
          throw Error(`Invalid or duplicate photo in ${directory}`);
        }
        seen.add(hash);
        photos.push({ bytes, name: 'archive-' + hash });
      }
      galleries.push({ building, roomCode, photos });
    }
  }
  return galleries;
}

async function upload(config, folder, photo) {
  const params = { folder, public_id: photo.name, overwrite: 'false', timestamp: Math.floor(Date.now() / 1000),
    transformation: INCOMING_TRANSFORMATION, allowed_formats: 'jpg,jpeg' };
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, String(value));
  form.set('api_key', config.apiKey);
  form.set('signature', signParams(params, config.apiSecret));
  form.set('file', new Blob([photo.bytes], { type: 'image/jpeg' }), 'room.jpg');
  const base = `https://api.cloudinary.com/v1_1/${config.cloudName}`;
  const publicId = folder + '/' + photo.name;
  const response = await fetch(base + '/image/upload', { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error(`Cloudinary upload HTTP ${response.status}: ${folder}`);
  let asset = await response.json();
  if (asset.existing) {
    // A previous upload may have succeeded before its database transaction committed.
    const auth = Buffer.from(config.apiKey + ':' + config.apiSecret).toString('base64');
    const existing = await fetch(base + '/resources/image/upload/' + encodeURIComponent(publicId), {
      headers: { Authorization: 'Basic ' + auth }, signal: AbortSignal.timeout(30000),
    });
    if (!existing.ok) throw Error(`Cloudinary lookup HTTP ${existing.status}: ${folder}`);
    asset = await existing.json();
  }
  const url = deliveryUrl(config.cloudName, publicId, asset.version, 'jpg');
  if (asset.public_id !== publicId || asset.resource_type !== 'image' || asset.type !== 'upload' ||
      !asset.asset_id || asset.format !== 'jpg' || !Number.isInteger(asset.version) || asset.secure_url !== url) {
    throw Error(`Unexpected photo metadata: ${folder}`);
  }
  return { assetId: asset.asset_id, publicId, url };
}

function checkGallery(rows, expected) {
  if (rows.length > expected.length || rows.some((row, i) => row.publicId !== expected[i] || row.sortOrder !== i)) {
    throw Error('Gallery already contains different photos or ordering. Current gallery preserved.');
  }
}

async function publish(db, config, galleries) {
  const reference = await db.roomImage.findFirst({ where: {
    room: { building: { code: { in: ['CG01', 'DD01', 'HM01'] } } },
    url: { startsWith: `https://res.cloudinary.com/${config.cloudName}/image/upload/` },
  }, select: { id: true } });
  if (!reference) throw Error('Cloudinary account does not match existing Rooms galleries.');
  const targets = [];
  for (const gallery of galleries) {
    const { building, roomCode, photos } = gallery;
    const room = await db.room.findFirstOrThrow({ where: {
      code: roomCode, buildingId: building.id, building: { code: building.code },
    }, include: { images: { orderBy: { sortOrder: 'asc' } } } });
    const folder = roomImageFolder(building.id, room.id);
    const expected = photos.map(photo => folder + '/' + photo.name);
    checkGallery(room.images, expected);
    targets.push({ room, folder, expected, gallery });
  }
  for (const { room, folder, expected, gallery } of targets) {
    const uploaded = [];
    for (const photo of gallery.photos.slice(room.images.length)) uploaded.push(await upload(config, folder, photo));
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${room.id} FOR UPDATE`;
      const rows = await tx.roomImage.findMany({ where: { roomId: room.id }, orderBy: { sortOrder: 'asc' } });
      checkGallery(rows, expected);
      if (rows.length < room.images.length) throw Error('Gallery changed during import.');
      for (let i = rows.length; i < expected.length; i++) {
        await tx.roomImage.create({ data: { roomId: room.id, sortOrder: i, ...uploaded[i - room.images.length] } });
      }
    });
    const saved = await db.roomImage.findMany({ where: { roomId: room.id }, orderBy: { sortOrder: 'asc' } });
    checkGallery(saved, expected);
    if (saved.length !== expected.length) throw Error('Incomplete gallery.');
    console.log(`${gallery.building.code}-${gallery.roomCode}: ${saved.length} verified`);
  }
}

let db;
try {
  const galleries = await readGalleries();
  console.log(`Checked ${galleries.reduce((n, g) => n + g.photos.length, 0)} archive photos for ${galleries.length} rooms.`);
  if (process.argv.includes('--apply')) {
    const config = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
    if (!config) throw Error('Missing CLOUDINARY_URL.');
    const engine = fileURLToPath(new URL('../node_modules/@prisma/engines/query_engine-windows.dll.node', import.meta.url));
    if (process.platform === 'win32' && existsSync(engine)) process.env.PRISMA_QUERY_ENGINE_LIBRARY ??= engine;
    db = new PrismaClient();
    await db.$connect();
    await publish(db, config, galleries);
  }
} catch (error) {
  console.error(error.name.startsWith('Prisma') ? `Database unavailable or rejected operation (${error.code ?? error.errorCode ?? error.name}).` : error.message);
  process.exitCode = 1;
} finally {
  if (db) await db.$disconnect().catch(() => {});
}
