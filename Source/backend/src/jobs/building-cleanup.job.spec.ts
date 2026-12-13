import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../common/prisma/prisma.service.js';

const provider = vi.hoisted(() => ({
  destroyAuthenticatedAsset: vi.fn(), destroyDeletedMeterPhoto: vi.fn(), destroyRoomImageByAssetId: vi.fn(),
  listChatPhotoAssets: vi.fn(), listDeletedMeterPhotoAssets: vi.fn(), listDeletedRoomPhotoAssets: vi.fn(),
}));
vi.mock('../modules/files/files.service.js', () => provider);
import { processBuildingCleanup } from './building-cleanup.job.js';

const key = 'building-cleanup:10';
const job = { version: 1, buildingId: 10, code: 'A', buildingPhoto: 'building-asset',
  roomPhotos: ['room-asset'], rooms: [100], meterRooms: [100], chatPhotos: ['chat-asset'], conversations: [40],
  meterPhotos: [{ roomId: 100, url: 'meter-url' }], meterAssets: [], recheckAfter: '2026-12-14T00:00:00Z' };

function fixture(initial = job) {
  let current: typeof job | null = structuredClone(initial);
  const tx = { $queryRaw: vi.fn(async () => []), building: { findUnique: vi.fn(async () => null) },
    roomImage: { findUnique: vi.fn(async () => null) }, chatMessage: { findUnique: vi.fn(async () => null) },
    meterReading: { findFirst: vi.fn(async () => null) },
    setting: {
      findUnique: vi.fn(async () => current ? { value: structuredClone(current) } : null),
      update: vi.fn(async ({ data }: any) => { current = structuredClone(data.value); return { value: current }; }),
      deleteMany: vi.fn(async () => { current = null; return { count: 1 }; }),
    } };
  const db = { ...tx, $transaction: vi.fn(async (run: (value: typeof tx) => unknown) => run(tx)) };
  return { db, tx, current: () => current };
}

beforeEach(() => {
  vi.resetAllMocks();
  provider.listDeletedRoomPhotoAssets.mockResolvedValue(['late-room']);
  provider.listChatPhotoAssets.mockResolvedValue(['late-chat']);
  provider.listDeletedMeterPhotoAssets.mockResolvedValue([{ assetId: 'late-meter', publicId: 'meters/10/100/late' }]);
  provider.destroyDeletedMeterPhoto.mockResolvedValue(true);
});

describe('BLD-13/D-71 Cloudinary cleanup queue', () => {
  it('cleans recorded immutable assets after commit and waits before the late-upload recheck', async () => {
    const { db } = fixture();
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-13T00:00:00Z')))
      .resolves.toEqual({ unresolved: 0, recheckPending: true });
    expect(provider.destroyRoomImageByAssetId.mock.calls.map(call => call[0])).toEqual(['building-asset', 'room-asset']);
    expect(provider.destroyAuthenticatedAsset).toHaveBeenCalledWith('chat-asset');
    expect(provider.listDeletedRoomPhotoAssets).not.toHaveBeenCalled();
    expect(db.setting.deleteMany).not.toHaveBeenCalled();
    vi.clearAllMocks();
    await processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-13T01:00:00Z'));
    expect(provider.destroyRoomImageByAssetId).not.toHaveBeenCalled();
    expect(provider.destroyAuthenticatedAsset).not.toHaveBeenCalled();
    expect(provider.destroyDeletedMeterPhoto).not.toHaveBeenCalled();
  });

  it('rechecks late room/private-chat uploads, never destroys an asset now referenced elsewhere', async () => {
    const { db, tx } = fixture();
    tx.building.findUnique.mockResolvedValue({ id: 99 } as never);
    db.roomImage.findUnique.mockImplementation(async ({ where }: any) => where.assetId === 'room-asset' ? { id: 2 } : null);
    await processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-15T00:00:00Z'));
    expect(provider.destroyRoomImageByAssetId.mock.calls.map(call => call[0])).toEqual(['late-room', 'late-meter']);
    expect(provider.destroyAuthenticatedAsset.mock.calls.map(call => call[0])).toEqual(['chat-asset', 'late-chat']);
    expect(db.setting.deleteMany).toHaveBeenCalledWith({ where: { key } });
  });

  it('keeps the job if an old meter URL cannot be verified or if the provider fails', async () => {
    const { db } = fixture();
    provider.destroyDeletedMeterPhoto.mockResolvedValueOnce(false);
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-15T00:00:00Z')))
      .resolves.toEqual({ unresolved: 1, recheckPending: false });
    expect(db.setting.deleteMany).not.toHaveBeenCalled();
    expect(provider.listDeletedMeterPhotoAssets).not.toHaveBeenCalled();
    provider.destroyRoomImageByAssetId.mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-15T00:00:00Z'))).rejects.toThrow('provider unavailable');
    expect(db.setting.deleteMany).not.toHaveBeenCalled();
  });

  it('commits each finished photo before a later failure, so retry resumes without repeating earlier deletions', async () => {
    const { db, current } = fixture();
    provider.destroyRoomImageByAssetId.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, job)).rejects.toThrow('provider unavailable');
    expect(current()).toMatchObject({ buildingPhoto: null, roomPhotos: ['room-asset'] });
    provider.destroyRoomImageByAssetId.mockClear().mockResolvedValue(undefined);
    await processBuildingCleanup(db as unknown as PrismaService, key, job, new Date('2026-12-13T00:00:00Z'));
    expect(provider.destroyRoomImageByAssetId.mock.calls.map(call => call[0])).toEqual(['room-asset']);
  });

  it('does not process a malformed queue item', async () => {
    const { db } = fixture();
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, { ...job, rooms: ['other'] } as never)).rejects.toThrow();
    expect(provider.destroyRoomImageByAssetId).not.toHaveBeenCalled();
  });

  it('finishes immediately when there are no photos or possible late room/chat uploads', async () => {
    const empty = { ...job, buildingPhoto: null, roomPhotos: [], rooms: [], meterRooms: [], chatPhotos: [], conversations: [], meterPhotos: [] };
    const { db } = fixture(empty);
    await expect(processBuildingCleanup(db as unknown as PrismaService, key, empty, new Date('2026-12-13T00:00:00Z')))
      .resolves.toEqual({ unresolved: 0, recheckPending: false });
    expect(db.setting.deleteMany).toHaveBeenCalledWith({ where: { key } });
  });
});
