import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { lockAdvisoryKey } from '../common/prisma/advisory-lock.js';
import { BUILDING_CLEANUP_PREFIX, type BuildingCleanup } from '../modules/buildings/building-deletion.js';
import { destroyAuthenticatedAsset, destroyDeletedMeterPhoto, destroyRoomImageByAssetId,
  listChatPhotoAssets, listDeletedMeterPhotoAssets, listDeletedRoomPhotoAssets } from '../modules/files/files.service.js';

const logger = new Logger('BuildingCleanupJob');

function cleanupValue(value: Prisma.JsonValue): BuildingCleanup | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.version !== 1 || typeof value.buildingId !== 'number' || !Number.isInteger(value.buildingId) || value.buildingId < 1 || typeof value.code !== 'string' ||
      !(value.buildingPhoto === null || typeof value.buildingPhoto === 'string') ||
      !Array.isArray(value.roomPhotos) || !value.roomPhotos.every(x => typeof x === 'string') ||
      !Array.isArray(value.rooms) || !value.rooms.every(x => typeof x === 'number' && Number.isInteger(x) && x > 0) ||
      !Array.isArray(value.meterRooms) || !value.meterRooms.every(x => typeof x === 'number' && Number.isInteger(x) && x > 0) ||
      !Array.isArray(value.chatPhotos) || !value.chatPhotos.every(x => typeof x === 'string') ||
      !Array.isArray(value.conversations) || !value.conversations.every(x => typeof x === 'number' && Number.isInteger(x) && x > 0) ||
      !Array.isArray(value.meterPhotos) || !value.meterPhotos.every(item => item && typeof item === 'object' && !Array.isArray(item)
        && Number.isInteger(item.roomId) && typeof item.url === 'string') ||
      !Array.isArray(value.meterAssets) || !value.meterAssets.every(item => item && typeof item === 'object' && !Array.isArray(item)
        && typeof item.assetId === 'string' && typeof item.publicId === 'string') ||
      typeof value.recheckAfter !== 'string' || !Number.isFinite(Date.parse(value.recheckAfter))) return null;
  return value as unknown as BuildingCleanup;
}

// Idempotent, safe to retry on another process or after provider/network failure.
export async function processBuildingCleanup(db: PrismaService, key: string, value: Prisma.JsonValue, now = new Date()) {
  const input = cleanupValue(value);
  if (!input || key !== BUILDING_CLEANUP_PREFIX + input.buildingId) throw new Error('Invalid building cleanup queue item');
  const triedMeters = new Set<string>();
  const triedAssets = new Set<string>();
  const meterKey = (item: BuildingCleanup['meterPhotos'][number]) => `${item.roomId}\0${item.url}`;
  for (;;) {
    // Each successful item commits independently. Multiple server instances
    // serialize on the queue key and cannot destroy an already-finished item.
    const step = await db.$transaction(async tx => {
      await lockAdvisoryKey(tx, 'rooms.building.cleanup', key);
      const row = await tx.setting.findUnique({ where: { key }, select: { value: true } });
      if (!row) return { kind: 'done' as const, unresolved: 0, recheckPending: false };
      const job = cleanupValue(row.value);
      if (!job || key !== BUILDING_CLEANUP_PREFIX + job.buildingId) throw new Error('Invalid building cleanup queue item');
      const save = async () => tx.setting.update({ where: { key }, data: { value: job as unknown as Prisma.InputJsonValue } });
      const finalCheck = now.getTime() >= Date.parse(job.recheckAfter);

      if (job.buildingPhoto) {
        const assetId = job.buildingPhoto;
        await lockAdvisoryKey(tx, 'rooms.building.photo', assetId);
        if (!await tx.building.findUnique({ where: { photoAssetId: assetId }, select: { id: true } })) await destroyRoomImageByAssetId(assetId);
        job.buildingPhoto = null;
        await save();
        return { kind: 'processed' as const };
      }
      if (job.roomPhotos.length) {
        const assetId = job.roomPhotos[0];
        if (!await tx.roomImage.findUnique({ where: { assetId }, select: { id: true } })) await destroyRoomImageByAssetId(assetId);
        job.roomPhotos = job.roomPhotos.filter(item => item !== assetId);
        await save();
        return { kind: 'processed' as const };
      }
      if (job.chatPhotos.length) {
        const assetId = job.chatPhotos[0];
        if (!await tx.chatMessage.findUnique({ where: { imageAssetId: assetId }, select: { id: true } })) await destroyAuthenticatedAsset(assetId);
        job.chatPhotos = job.chatPhotos.filter(item => item !== assetId);
        await save();
        return { kind: 'processed' as const };
      }
      const meter = job.meterPhotos.find(item => !triedMeters.has(meterKey(item)));
      if (meter) {
        if (!await destroyDeletedMeterPhoto(tx, job.buildingId, meter.roomId, meter.url)) return { kind: 'meter' as const, token: meterKey(meter) };
        job.meterPhotos = job.meterPhotos.filter(item => meterKey(item) !== meterKey(meter));
        await save();
        return { kind: 'processed' as const };
      }
      if (finalCheck && job.rooms.length) {
        const roomId = job.rooms[0];
        const assets = await listDeletedRoomPhotoAssets(job.buildingId, roomId);
        job.roomPhotos = [...new Set([...job.roomPhotos, ...assets])];
        job.rooms = job.rooms.filter(item => item !== roomId);
        await save();
        return { kind: 'processed' as const };
      }
      if (finalCheck && job.conversations.length) {
        const conversationId = job.conversations[0];
        const assets = await listChatPhotoAssets(conversationId);
        job.chatPhotos = [...new Set([...job.chatPhotos, ...assets])];
        job.conversations = job.conversations.filter(item => item !== conversationId);
        await save();
        return { kind: 'processed' as const };
      }
      // Never enumerate an ambiguous meter folder until its old URL is safely resolved.
      const blockedRooms = new Set(job.meterPhotos.map(item => item.roomId));
      const meterRoom = finalCheck ? job.meterRooms.find(id => !blockedRooms.has(id)) : undefined;
      if (meterRoom !== undefined) {
        const assets = await listDeletedMeterPhotoAssets(job.buildingId, meterRoom);
        for (const asset of assets) if (!job.meterAssets.some(item => item.assetId === asset.assetId)) job.meterAssets.push(asset);
        job.meterRooms = job.meterRooms.filter(id => id !== meterRoom);
        await save();
        return { kind: 'processed' as const };
      }
      const meterAsset = job.meterAssets.find(item => !triedAssets.has(item.assetId));
      if (meterAsset) {
        if (!new RegExp(`^meters/${job.buildingId}/[1-9]\\d*/[A-Za-z0-9_-]+$`).test(meterAsset.publicId)) throw new Error('Invalid meter cleanup asset');
        if (await tx.meterReading.findFirst({ where: { photoUrl: { contains: `/${meterAsset.publicId}.` } }, select: { id: true } })) {
          return { kind: 'meterAsset' as const, token: meterAsset.assetId };
        }
        await destroyRoomImageByAssetId(meterAsset.assetId);
        job.meterAssets = job.meterAssets.filter(item => item.assetId !== meterAsset.assetId);
        await save();
        return { kind: 'processed' as const };
      }
      const unresolved = job.meterPhotos.length + job.meterAssets.length;
      const scansRemain = job.rooms.length > 0 || job.meterRooms.length > 0 || job.conversations.length > 0;
      if (!unresolved && !scansRemain) {
        await tx.setting.deleteMany({ where: { key } });
      }
      return { kind: 'done' as const, unresolved, recheckPending: !finalCheck && scansRemain };
    }, { timeout: 60_000, maxWait: 10_000 });
    if (step.kind === 'done') return { unresolved: step.unresolved, recheckPending: step.recheckPending };
    if (step.kind === 'meter') triedMeters.add(step.token);
    if (step.kind === 'meterAsset') triedAssets.add(step.token);
  }
}

@Injectable()
export class BuildingCleanupJob implements OnApplicationBootstrap {
  constructor(private readonly db: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'test') void this.run();
  }

  @Cron('*/10 * * * *', { name: 'building-cleanup', timeZone: 'Asia/Ho_Chi_Minh' })
  async run() {
    try {
      const jobs = await this.db.setting.findMany({ where: { key: { startsWith: BUILDING_CLEANUP_PREFIX } },
        select: { key: true, value: true }, orderBy: { key: 'asc' } });
      for (const job of jobs) {
        try { await processBuildingCleanup(this.db, job.key, job.value); }
        catch { logger.warn(`Building photo cleanup pending: ${job.key}`); }
      }
      // A carry record is relevant for at most one Hanoi calendar day.
      await this.db.setting.deleteMany({ where: { key: { startsWith: 'dvq:' },
        updatedAt: { lt: new Date(Date.now() - 48 * 60 * 60 * 1_000) } } });
    } catch { logger.warn('Building photo cleanup queue is unavailable; will retry'); }
  }
}
