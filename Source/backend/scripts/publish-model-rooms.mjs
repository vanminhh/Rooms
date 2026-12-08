// Owner-approved sample inventory for the three homepage models (UI-21, ROOM-05, PRC-04).
// From Source/backend: node --env-file=.env scripts/publish-model-rooms.mjs
// Repeatable: create missing slots, fill missing details, and retain existing approved prices and photos.
import { readFile } from 'node:fs/promises';
import { sampleRoomLabels } from '../prisma/sample-room-labels.ts';
import { PrismaClient } from '@prisma/client';
import { modelBuildings } from '../../frontend/src/features/public/model-catalog.ts';
import { todayHanoi } from '../src/common/date/today.ts';
import { publicRoomWhere } from '../src/common/rooms/public-room.ts';
import { parseCloudinaryUrl, roomImageFolder, signParams, INCOMING_TRANSFORMATION } from '../src/modules/files/cloudinary.ts';

const prisma = new PrismaClient();
const today = todayHanoi();
const buildings = [
  { model: 'DD01', code: 'DD01', basePrice: 3_600_000 },
  { model: 'HM02', code: 'HM01', basePrice: 3_200_000 },
  { model: 'CG03', code: 'CG01', basePrice: 3_900_000 },
];
const reason = 'Owner-approved homepage model sample inventory, 01/12/2026 (UI-21)';

async function uploadPhoto(config, room, file, index) {
  const params = {
    folder: roomImageFolder(room.buildingId, room.id),
    public_id: `model-sample-${index + 1}`,
    overwrite: 'false',
    timestamp: Math.floor(Date.now() / 1000),
    transformation: INCOMING_TRANSFORMATION,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, String(value));
  form.set('api_key', config.apiKey);
  form.set('signature', signParams(params, config.apiSecret));
  form.set('file', file);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(60_000),
  });
  const image = await response.json();
  if (!response.ok || !image.asset_id || !image.public_id || !image.secure_url) {
    throw new Error(`Photo upload failed for room ${room.id} (${response.status}). Run again to resume.`);
  }
  await prisma.roomImage.upsert({
    where: { assetId: image.asset_id }, update: {},
    create: { roomId: room.id, url: image.secure_url, publicId: image.public_id, assetId: image.asset_id, sortOrder: index },
  });
}

async function publishBuilding(spec, bossId) {
  const model = modelBuildings.find(item => item.id === spec.model);
  return prisma.$transaction(async tx => {
    const building = await tx.building.findUnique({ where: { code: spec.code } });
    if (!building) throw new Error(`Building ${spec.code} is missing. Expected the existing three Rooms buildings.`);
    await tx.$queryRaw`SELECT id FROM buildings WHERE id = ${building.id} FOR UPDATE`;
    if (!building.isActive) {
      await tx.building.update({ where: { id: building.id }, data: { isActive: true } });
      await tx.auditLog.create({ data: { actorId: bossId, action: 'building.unlock', entity: 'building', entityId: building.id, after: { source: reason } } });
    }
    for (const kind of ['ELECTRIC', 'WATER']) {
      const current = await tx.ratePlan.findFirst({ where: { buildingId: building.id, kind, status: 'APPROVED', effectiveFrom: { lte: today } } });
      if (current) continue;
      await tx.ratePlan.updateMany({ where: { buildingId: building.id, kind, serviceId: null, OR: [
        { status: 'PENDING' }, { status: 'APPROVED', effectiveFrom: { gt: today } },
      ] }, data: { status: 'SUPERSEDED' } });
      const rate = await tx.ratePlan.create({ data: {
        buildingId: building.id, kind, effectiveFrom: today, status: 'APPROVED', reason,
        proposedById: bossId, reviewedById: bossId, reviewedAt: new Date(),
        tiers: { create: [{ tierNo: 1, upTo: null, unitPrice: kind === 'ELECTRIC' ? 3500 : building.waterMode === 'PER_PERSON' ? 100_000 : 15_000 }] },
      } });
      await tx.auditLog.create({ data: { actorId: bossId, action: 'rate.approve', entity: 'rate_plan', entityId: rate.id, after: { source: reason, buildingId: building.id } } });
    }
    let created = 0;
    let occupied = 0;
    for (const slot of model.rooms) {
      // Serialize concurrent runs and staff edits for this building's room inventory.
      await tx.$queryRaw`SELECT id FROM rooms WHERE building_id = ${building.id} AND code = ${slot.code} FOR UPDATE`;
      const existing = await tx.room.findUnique({ where: { buildingId_code: { buildingId: building.id, code: slot.code } },
        include: { contracts: { where: { status: { in: ['HOLD', 'ACTIVE'] } }, select: { id: true } } } });
      if (existing?.contracts.length) { occupied++; continue; }
      const loft = spec.model === 'HM02' && slot.floor === 1;
      const balcony = slot.row === 0 && slot.floor > 1;
      const areaM2 = loft ? 30 : 24 + slot.col * 4 + (slot.row === 0 ? 4 : 0);
      const details = {
        floor: slot.floor, areaM2, maxOccupants: areaM2 >= 30 ? 3 : 2,
        roomType: loft ? 'LOFT' : 'STUDIO', hasBalcony: balcony, hasWindow: true, petsAllowed: false,
        furniture: ['Giường và đệm', 'Tủ quần áo', 'Điều hòa', 'Bếp từ', 'Tủ lạnh', 'Bình nóng lạnh'],
        description: 'Thông tin mẫu để xem thử giao diện, có thể chỉnh sửa sau. Phòng khép kín có khu bếp và nhà vệ sinh riêng. Ảnh đang dùng tạm từ thư viện Rooms.',
      };
      let room;
      if (existing) {
        room = await tx.room.update({ where: { id: existing.id }, data: {
          isActive: true, underMaintenance: false,
          roomType: existing.roomType ?? details.roomType,
          hasBalcony: existing.hasBalcony ?? details.hasBalcony,
          hasWindow: existing.hasWindow ?? true, petsAllowed: existing.petsAllowed ?? false,
          description: existing.description || details.description,
          furniture: Array.isArray(existing.furniture) && existing.furniture.length ? existing.furniture : details.furniture,
        } });
      } else {
        room = await tx.room.create({ data: { buildingId: building.id, code: slot.code, ...details, roomTypes: sampleRoomLabels(details.roomType, slot.code) } });
        created++;
      }
      if (room.price === null) {
        const price = spec.basePrice + (slot.floor - 1) * 100_000 + (balcony ? 400_000 : 0) + slot.col * 300_000 + (loft ? 600_000 : 0);
        const approved = await tx.roomPrice.findFirst({ where: { roomId: room.id, status: 'APPROVED', effectiveFrom: { lte: today } },
          orderBy: [{ effectiveFrom: 'desc' }, { reviewedAt: 'desc' }] });
        if (approved) {
          await tx.room.update({ where: { id: room.id }, data: { price: approved.price } });
        } else {
          await tx.roomPrice.updateMany({ where: { roomId: room.id, OR: [
            { status: 'PENDING' }, { status: 'APPROVED', effectiveFrom: { gt: today } },
          ] }, data: { status: 'SUPERSEDED' } });
          const proposal = await tx.roomPrice.create({ data: { roomId: room.id, price, status: 'APPROVED', effectiveFrom: today,
            reason, proposedById: bossId, reviewedById: bossId, reviewedAt: new Date() } });
          await tx.room.update({ where: { id: room.id }, data: { price } });
          await tx.auditLog.create({ data: { actorId: bossId, action: 'price.approve', entity: 'room_price', entityId: proposal.id, after: { source: reason, roomId: room.id, price } } });
        }
      }
      await tx.auditLog.create({ data: { actorId: bossId, action: existing ? 'room.update' : 'room.create', entity: 'room', entityId: room.id, after: { source: reason } } });
    }
    return { code: spec.code, id: building.id, created, occupied };
  }, { timeout: 60_000 });
}

try {
  await prisma.$connect();
  const config = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  if (!config) throw new Error('CLOUDINARY_URL is required to copy temporary room photographs.');
  const boss = await prisma.user.findFirst({ where: { role: 'BOSS', isActive: true }, select: { id: true } });
  if (!boss) throw new Error('An active Boss account is required.');
  // Use the existing Rooms photography. Upload separate immutable assets for each room (ROOM-07).
  const photos = await Promise.all(['rooms-hanoi-room.webp', 'auth-room.webp'].map(async name => {
    const bytes = await readFile(new URL(`../../frontend/public/images/${name}`, import.meta.url));
    return `data:image/webp;base64,${bytes.toString('base64')}`;
  }));
  const summary = [];
  for (const spec of buildings) {
    const result = await publishBuilding(spec, boss.id);
    const rooms = await prisma.room.findMany({ where: { buildingId: result.id, code: { in: modelBuildings.find(item => item.id === spec.model).rooms.map(item => item.code) },
      ...publicRoomWhere(today) }, include: { images: true } });
    for (const room of rooms) {
      if (room.images.some(image => !image.publicId.endsWith('/model-sample-1') && !image.publicId.endsWith('/model-sample-2'))) continue;
      for (const [index, photo] of photos.entries()) {
        if (!room.images.some(image => image.publicId.endsWith(`/model-sample-${index + 1}`))) await uploadPhoto(config, room, photo, index);
      }
    }
    summary.push({ ...result, publicRooms: rooms.length });
    console.log(JSON.stringify(summary.at(-1)));
  }
  if (summary.some(item => item.publicRooms === 0)) throw new Error('One of the three buildings still has no public rooms.');
  console.log('Published all three buildings. Refresh /timphong. Building links use /phong?buildingId=<id>.');
} catch (error) {
  // Connection errors may contain credentials. Print a code and an actionable, non-secret message only.
  console.error(error.name === 'PrismaClientInitializationError'
    ? 'DATABASE_UNREACHABLE: could not connect to the configured database. No data was applied before connection.'
    : error.code ? `Database operation failed (${error.code}). Run again to resume.` : error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
