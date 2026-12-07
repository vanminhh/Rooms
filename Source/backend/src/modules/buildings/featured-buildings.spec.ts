import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { publicBuildingWhere, publicRoomWhere } from '../../common/rooms/public-room.js';
import type { BuildingContactService } from './building-contact.service.js';
import { PublicBuildingsService } from './public-buildings.service.js';

it('UI-21/RPT-01 ranks public buildings by three Hanoi calendar months of receipts and returns only public card data', async () => {
  vi.useFakeTimers();
  const now = new Date('2026-12-31T17:01:00Z'); // January in Hanoi
  vi.setSystemTime(now);
  try {
    const candidates = [5, 4, 3, 2, 1].map(id => ({
      id, code: 'B' + id, name: 'Building ' + id, district: 'District', ward: 'Ward', address: 'Street', description: null,
      _count: { rooms: id === 3 ? 0 : 2 }, rooms: id === 3 ? [] : [{ price: 2500000 }],
    }));
    const db = {
      building: { findMany: vi.fn().mockResolvedValue(candidates) },
      payment: { findMany: vi.fn().mockResolvedValue([1, 2, 3, 4, 5].map(buildingId => ({
        paidAt: now, amount: buildingId === 5 ? 400 : 200, invoice: { type: 'MONTHLY', contract: { buildingId } },
      }))) },
      settlement: { findMany: vi.fn().mockResolvedValue([{ contract: { buildingId: 3 }, deposit: 900, net: 600, createdAt: now }]) },
    };
    const result = await new PublicBuildingsService(db as unknown as PrismaService, {} as BuildingContactService).featured();
    expect(result.map(b => b.id)).toEqual([3, 5, 1]);
    expect(result[0]).toEqual({ id: 3, code: 'B3', name: 'Building 3', district: 'District', ward: 'Ward', address: 'Street',
      description: null, vacancyCount: 0, lowestPrice: null });
    const today = new Date('2027-01-01T00:00:00Z');
    expect(db.building.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: publicBuildingWhere(today, true),
      select: expect.objectContaining({ _count: { select: { rooms: { where: publicRoomWhere(today) } } } }) }));
    const dates = { gte: new Date('2026-10-31T17:00:00Z'), lte: now };
    expect(db.payment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
      paidAt: dates, invoice: { contract: { buildingId: { in: [5, 4, 3, 2, 1] } }, type: { in: ['MONTHLY', 'FINAL'] } },
    } }));
    expect(db.settlement.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
      createdAt: dates, contract: { buildingId: { in: [5, 4, 3, 2, 1] } },
    } }));
  } finally { vi.useRealTimers(); }
});
