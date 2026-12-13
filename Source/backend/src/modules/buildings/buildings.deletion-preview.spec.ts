import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { BuildingsService } from './buildings.service.js';

const boss = { id: 1, role: 'BOSS', buildingIds: null } as AuthUser;
const manager = { id: 2, role: 'MANAGER', buildingIds: [7] } as AuthUser;

function fixture(contractCount = 0) {
  const count = (value: number) => ({ count: vi.fn().mockResolvedValue(value) });
  const tx = {
    building: { findUnique: vi.fn().mockResolvedValue({ isActive: true, photoAssetId: null }) },
    contract: count(contractCount), room: count(3), viewing: count(2), publicInquiry: { ...count(1), findMany: vi.fn().mockResolvedValue([]) },
    task: { ...count(4), findMany: vi.fn().mockResolvedValue([]) }, announcement: count(5), meterReading: count(6), chatConversation: count(7), roomImage: count(8),
    roomPrice: count(9), ratePlan: count(10), service: count(11), buildingSetting: count(12), chatMessage: count(13),
  };
  const db = { $transaction: vi.fn(async (run: (client: typeof tx) => unknown) => run(tx)),
    setting: { findMany: vi.fn().mockResolvedValue([{ value: { buildingId: 7, code: 'A7', recheckAfter: '2026-12-14T00:00:00Z',
      meterPhotos: [{ url: 'sensitive-internal-url', roomId: 3 }], chatPhotos: ['private-asset'] } }]) } };
  return { tx, db, service: new BuildingsService(db as unknown as PrismaService, {} as AuditService) };
}

describe('BLD-13 / D-71 building deletion preview', () => {
  it('returns counts and permits the delete flow when there has never been a contract, even with viewings', async () => {
    const { tx, service } = fixture();
    await expect(service.deletionPreview(boss, 7)).resolves.toEqual({
      hasContractHistory: false, isActive: true, counts: {
        rooms: 3, viewings: 2, publicInquiries: 1, tasks: 4, announcements: 5,
        meterReadings: 6, chatConversations: 7, roomImages: 8, roomPrices: 9, ratePlans: 10, services: 11, overrides: 12,
        meterPhotos: 6, chatPhotos: 13, exteriorPhotos: 0, privateTasks: 0, inquiryTasksToStop: 0, survivingTasksToDetach: 0,
      },
    });
    expect(tx.contract.count).toHaveBeenCalledWith({ where: { buildingId: 7 } });
    expect(tx.viewing.count).toHaveBeenCalledWith({ where: { room: { buildingId: 7 } } });
  });

  it('marks any past contract as history, without filtering by current status', async () => {
    const { tx, service } = fixture(1);
    expect((await service.deletionPreview(boss, 7)).hasContractHistory).toBe(true);
    expect(tx.contract.count).toHaveBeenCalledWith({ where: { buildingId: 7 } });
  });

  it('refuses a manager without querying the database', async () => {
    const { db, service } = fixture();
    await expect(service.deletionPreview(manager, 7)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('returns not found for a missing building without counting its history', async () => {
    const { tx, service } = fixture();
    tx.building.findUnique.mockResolvedValueOnce(null);
    await expect(service.deletionPreview(boss, 7)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.contract.count).not.toHaveBeenCalled();
  });

  it('reports cleanup status to Boss without exposing image IDs or URLs, and denies managers', async () => {
    const { db, service } = fixture();
    await expect(service.deletionCleanups(boss)).resolves.toEqual([{ buildingId: 7, code: 'A7',
      recheckAfter: '2026-12-14T00:00:00Z', meterPhotoCount: 1 }]);
    const calls = db.setting.findMany.mock.calls.length;
    await expect(service.deletionCleanups(manager)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.setting.findMany.mock.calls.length).toBe(calls);
  });
});
