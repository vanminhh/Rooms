import { Logger } from '@nestjs/common';
import type { PrismaService } from '../common/prisma/prisma.service.js';
import { TeamPhotoPurgeJob } from './team-photo-purge.job.js';

// TEAM-18/23: each photo expires 90 days after its message; the message itself stays.
const NOW = new Date('2026-12-08T20:50:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

interface Row { id: number; imageAssetId: string | null; imageDeletedAt: Date | null; createdAt: Date; body: string }
interface Photo { messageId: number; position: number; assetId: string; deletedAt: Date | null }

describe('TEAM-18 team photo purge job', () => {
  let rows: Row[];
  let extras: Photo[];
  const provider = vi.fn();
  const db = {
    teamMessagePhoto: {
      findMany: vi.fn(({ where }: { where: { message: { createdAt: { lt: Date } } } }) => {
        const old = rows.filter(r => r.createdAt < where.message.createdAt.lt);
        return old.flatMap(row => [
          // The first slot is kept in sync by the database trigger.
          ...(row.imageAssetId !== null && row.imageDeletedAt === null
            ? [{ messageId: row.id, position: 1, assetId: row.imageAssetId }] : []),
          ...extras.filter(photo => photo.messageId === row.id && photo.deletedAt === null),
        ]);
      }),
      updateMany: vi.fn(({ where, data }: { where: { messageId: number; position: number }; data: { deletedAt: Date } }) => {
        const row = extras.find(p => p.messageId === where.messageId && p.position === where.position && !p.deletedAt);
        if (row) row.deletedAt = data.deletedAt;
        return { count: row ? 1 : 0 };
      }),
    },
    teamMessage: {
      updateMany: vi.fn(({ where, data }: { where: { id: number; imageDeletedAt: null }; data: { imageDeletedAt: Date } }) => {
        const row = rows.find(r => r.id === where.id && r.imageDeletedAt === null);
        if (row) row.imageDeletedAt = data.imageDeletedAt;
        return { count: row ? 1 : 0 };
      }),
    },
  };
  const job = new TeamPhotoPurgeJob(db as unknown as PrismaService);
  const destroyed = () => provider.mock.calls.map(([, init]) => (init as { body: URLSearchParams }).body.get('asset_id'));

  beforeEach(() => {
    vi.stubEnv('CLOUDINARY_URL', 'cloudinary://test-key:test-secret@rooms-demo');
    db.teamMessage.updateMany.mockClear();
    db.teamMessagePhoto.updateMany.mockClear();
    provider.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ result: 'ok' }) });
    vi.stubGlobal('fetch', provider);
    rows = [
      { id: 1, imageAssetId: 'old-asset', imageDeletedAt: null, createdAt: new Date(NOW.getTime() - 91 * DAY), body: 'Ảnh hóa đơn' },
      { id: 2, imageAssetId: 'edge-asset', imageDeletedAt: null, createdAt: new Date(NOW.getTime() - 90 * DAY), body: 'Đúng 90 ngày' },
      { id: 3, imageAssetId: null, imageDeletedAt: null, createdAt: new Date(NOW.getTime() - 200 * DAY), body: 'Chỉ chữ' },
      { id: 4, imageAssetId: 'new-asset', imageDeletedAt: null, createdAt: new Date(NOW.getTime() - 1 * DAY), body: 'Mới' },
    ];
    extras = [];
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('TEAM-18: destroys a photo older than 90 days and marks it; exactly 90 days and newer photos stay', async () => {
    await job.run(NOW);
    expect(destroyed()).toEqual(['old-asset']);
    expect(rows.map(r => [r.id, r.imageDeletedAt])).toEqual([[1, NOW], [2, null], [3, null], [4, null]]);
    expect(rows[0]).toMatchObject({ imageAssetId: 'old-asset', body: 'Ảnh hóa đơn' });
  });

  it('TEAM-18: a second run does nothing', async () => {
    await job.run(NOW);
    provider.mockClear();
    await job.run(NOW);
    expect(provider).not.toHaveBeenCalled();
    expect(db.teamMessage.updateMany).toHaveBeenCalledTimes(1);
  });

  it('TEAM-17/18: a Cloudinary failure leaves the photo for the next run and logs neither content nor asset id', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rows[1]!.createdAt = new Date(NOW.getTime() - 95 * DAY);
    provider.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    await job.run(NOW);
    expect(destroyed()).toEqual(['old-asset', 'edge-asset']);
    expect(rows.map(r => r.imageDeletedAt)).toEqual([null, NOW, null, null]);
    const text = JSON.stringify(warn.mock.calls);
    expect(text).not.toMatch(/old-asset|Ảnh hóa đơn/);
    await job.run(NOW);
    expect(rows[0]!.imageDeletedAt).toEqual(NOW);
  });

  it('TEAM-18/23: each slot is marked separately and only the failed photo is retried', async () => {
    extras = [
      { messageId: 1, position: 2, assetId: 'slot-two', deletedAt: null },
      { messageId: 1, position: 3, assetId: 'slot-three', deletedAt: null },
      { messageId: 4, position: 2, assetId: 'new-slot', deletedAt: null },
    ];
    provider
      .mockResolvedValueOnce({ ok: true, json: async () => ({ result: 'ok' }) })
      .mockResolvedValueOnce({ ok: false, status: 500 });
    await job.run(NOW);
    expect(destroyed()).toEqual(['old-asset', 'slot-two', 'slot-three']);
    expect(rows[0]!.imageDeletedAt).toEqual(NOW);
    expect(extras.map(photo => photo.deletedAt)).toEqual([null, NOW, null]);
    provider.mockClear();
    await job.run(NOW);
    expect(destroyed()).toEqual(['slot-two']);
    expect(extras.map(photo => photo.deletedAt)).toEqual([NOW, NOW, null]);
  });
});
