import { ForbiddenException } from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

// Prisma is the database edge; this exercises the real room-listing service.
function room(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    buildingId: 10,
    code: '203',
    floor: 2,
    areaM2: { toString: () => '24.5' },
    price: 2500000,
    maxOccupants: 2,
    isActive: true,
    underMaintenance: false,
    contracts: [],
    prices: [],
    _count: { images: 3 },
    ...overrides,
  };
}

function harness(rows: unknown[] = [], total = rows.length) {
  const prisma = {
    room: {
      findMany: vi.fn(async () => rows),
      count: vi.fn(async () => total),
    },
  };
  return { prisma, service: new RoomsService(prisma as any) };
}

const boss = { id: 1, role: 'BOSS', mustChangePassword: false, buildingIds: null } as any;
const manager = { id: 2, role: 'MANAGER', mustChangePassword: false, buildingIds: [10, 12] } as any;

describe('BE-P2-20 · rooms floor grid', () => {
  it('ROOM-01/07: the grid returns one ordered cover and equipment without internal notes', async () => {
    const h = harness([room({ images: [{ url: '/cover.jpg' }], furniture: ['Bed'], hasBalcony: false, hasWindow: null, internalNote: 'private' })]);
    const page = await h.service.list(manager, { buildingId: 10 });
    expect(page.data[0]).toMatchObject({ preview: { imageUrl: '/cover.jpg', furniture: ['Bed'], hasBalcony: false, hasWindow: null } });
    expect(page.data[0]).not.toHaveProperty('internalNote');
    expect(h.prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({ include: expect.objectContaining({
      images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1, select: { url: true } },
    }) }));
  });

  it('CON-02 / SCOPE-02: contract options identify the building and eligible room among duplicate room codes', async () => {
    const first = { code: 'A', name: 'Tòa A', isActive: true };
    const second = { code: 'B', name: 'Tòa B', isActive: true };
    const rows = [room({ building: first }), room({ id: 102, buildingId: 12, building: second, price: null })];
    const { prisma, service } = harness(rows);
    prisma.room.findMany.mockResolvedValueOnce(rows).mockResolvedValueOnce([{ id: 101 }]);
    const result = await service.list(manager, { includeInactive: true, forContract: true });
    expect(result.data).toMatchObject([
      { id: 101, code: '203', building: first, contractEligible: true },
      { id: 102, code: '203', building: second, contractEligible: false },
    ]);
    expect(prisma.room.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: {
      id: { in: [101, 102] }, AND: [
        { buildingId: { in: [10, 12] }, building: { isActive: true } },
        expect.objectContaining({ isActive: true, underMaintenance: false, price: { not: null } }),
      ],
    } }));
  });

  it('API-02: returns an empty page with exact pagination metadata and one query per operation', async () => {
    const { service, prisma } = harness([], 0);
    const result = await service.list(boss, { page: 1, limit: 20 });

    expect(result).toEqual({ data: [], meta: { page: 1, limit: 20, total: 0 } });
    expect(prisma.room.findMany).toHaveBeenCalledOnce();
    expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0, take: 20 }));
    expect(prisma.room.count).toHaveBeenCalledOnce();
  });

  it('API-02, ROOM-01, G-01: maps the complete grid item with integer-or-null price and stable floor ordering', async () => {
    // Freeze at the proposal's Hanoi calendar date so PRC-07 stays non-expired.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-02T17:00:00.000Z'));
    try {
      const { service, prisma } = harness([room({
        prices: [{ id: 7, price: 2_500_000, effectiveFrom: new Date('2026-11-03T00:00:00.000Z') }],
      })], 1);
      const result = await service.list(boss, { page: 1, limit: 1 });

      expect(result.meta).toEqual({ page: 1, limit: 1, total: 1 });
      expect(result.data[0]).toMatchObject({
        id: 101, buildingId: 10, code: '203', floor: 2, areaM2: 24.5,
        price: 2500000, maxOccupants: 2, isActive: true, underMaintenance: false,
        status: 'Trống', pendingProposal: { id: 7, price: 2_500_000, effectiveFrom: '2026-11-03', expired: false }, imageCount: 3,
      });
      expect(Number.isInteger(result.data[0].price)).toBe(true);
      expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
        orderBy: [{ floor: 'asc' }, { code: 'asc' }, { id: 'asc' }], skip: 0, take: 1,
      }));
      expect(prisma.room.findMany).toHaveBeenCalledOnce();
      expect(prisma.room.count).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('API-02: uses requested page and maximum limit without changing result metadata', async () => {
    const { service, prisma } = harness([room({ price: null })], 101);
    const result = await service.list(boss, { page: 2, limit: 100, sort: '-floor' });

    expect(result.meta).toEqual({ page: 2, limit: 100, total: 101 });
    expect(result.data[0]?.price).toBeNull();
    expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 100, take: 100, orderBy: [{ floor: 'desc' }, { code: 'asc' }, { id: 'asc' }],
    }));
  });

  it('BLD-07: defaults to hiding locked buildings and locked rooms', async () => {
    const { service, prisma } = harness();
    await service.list(boss, {});
    expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { building: { isActive: true }, isActive: true },
    }));
  });

  it('BLD-07, SCOPE-02: Boss can include locked buildings and rooms, while a manager can include only locked rooms in active buildings', async () => {
    const bossHarness = harness();
    await bossHarness.service.list(boss, { includeInactive: true });
    expect(bossHarness.prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));

    const managerHarness = harness();
    await managerHarness.service.list(manager, { includeInactive: true });
    expect(managerHarness.prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { buildingId: { in: [10, 12] }, building: { isActive: true } },
    }));
  });

  it('API-08, SCOPE-02: manager list without buildingId is limited to assigned buildings and explicit foreign building returns 403', async () => {
    const { service, prisma } = harness();
    await service.list(manager, {});
    expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { buildingId: { in: [10, 12] }, building: { isActive: true }, isActive: true },
    }));

    await expect(service.list(manager, { buildingId: 99 })).rejects.toMatchObject({
      constructor: ForbiddenException, status: 403, response: { message: 'OUT_OF_SCOPE' },
    });
    expect(prisma.room.findMany).toHaveBeenCalledOnce();
    expect(prisma.room.count).toHaveBeenCalledOnce();
  });

  it('PRC-07, G-02: compares date-only proposals at the Asia/Ho_Chi_Minh month boundary and excludes approved proposals', async () => {
    // 17:30 UTC on Oct 31 is already Nov 1 in Hanoi (UTC+7).
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T17:30:00.000Z'));
    try {
      const previous = new Date('2026-10-31T00:00:00.000Z');
      const today = new Date('2026-11-01T00:00:00.000Z');
      const { service, prisma } = harness([
        room({ id: 1, code: '201', prices: [{ id: 11, price: 2_600_000, effectiveFrom: previous }] }),
        room({ id: 2, code: '202', prices: [{ id: 12, price: 2_700_000, effectiveFrom: today }] }),
        room({ id: 3, code: '203', prices: [] }),
      ]);

      const result = await service.list(boss, { page: 1, limit: 20 });
      expect(result.data.map((item) => item.pendingProposal)).toEqual([
        { id: 11, price: 2_600_000, effectiveFrom: '2026-10-31', expired: true },
        { id: 12, price: 2_700_000, effectiveFrom: '2026-11-01', expired: false },
        null,
      ]);
      expect(prisma.room.findMany).toHaveBeenCalledWith(expect.objectContaining({
        include: expect.objectContaining({ prices: expect.objectContaining({ where: { status: 'PENDING' } }) }),
      }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('API-02: performs exactly one findMany and one count regardless of page row count', async () => {
    const { service, prisma } = harness(Array.from({ length: 30 }, (_, index) => room({ id: index + 1 })), 30);
    const result = await service.list(boss, { page: 1, limit: 100 });

    expect(result.data).toHaveLength(30);
    expect(prisma.room.findMany).toHaveBeenCalledOnce();
    expect(prisma.room.count).toHaveBeenCalledOnce();
  });
});

describe('ROOM-11 · current renter on the staff grid', () => {
  const day = (text: string) => new Date(`${text}T00:00:00.000Z`);
  const person = (fullName: string, extra: Record<string, unknown> = {}) =>
    ({ fullName, phone: null, isSigner: false, moveOutDate: null, ...extra });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T03:00:00.000Z')); // 27/11/2026 in Hanoi
  });
  afterEach(() => vi.useRealTimers());

  it('ROOM-11: an ACTIVE room shows the signer name and phone and counts people not yet moved out, departure today included', async () => {
    const { service } = harness([room({
      contracts: [{ id: 151, status: 'ACTIVE', occupants: [
        person('Nguyễn Văn A', { isSigner: true, phone: '0912345678' }),
        person('Trần Thị B', { moveOutDate: day('2026-11-27') }),
        person('Lê Văn C', { moveOutDate: day('2026-11-26') }),
      ] }],
    })]);
    const [item] = (await service.list(boss, { page: 1, limit: 20 })).data;

    expect(item.status).toBe('Đang thuê');
    expect(item.occupancy).toEqual({ contractId: 151, contractStatus: 'ACTIVE', signerName: 'Nguyễn Văn A', signerPhone: '0912345678', occupantCount: 2 });
  });

  it('ROOM-11: a HOLD room counts the people who will move in later', async () => {
    const { service } = harness([room({
      contracts: [{ id: 152, status: 'HOLD', occupants: [
        person('Phạm Thị D', { isSigner: true, phone: '0987654321' }),
        person('Phạm Văn E'),
      ] }],
    })]);
    const [item] = (await service.list(boss, { page: 1, limit: 20 })).data;

    expect(item.status).toBe('Đã cọc');
    expect(item.occupancy).toEqual({ contractId: 152, contractStatus: 'HOLD', signerName: 'Phạm Thị D', signerPhone: '0987654321', occupantCount: 2 });
  });

  it('ROOM-11: the ACTIVE contract wins over a HOLD renewal, and an empty room has no occupancy', async () => {
    const { service } = harness([
      room({ contracts: [
        { id: 155, status: 'HOLD', occupants: [person('Người mới', { isSigner: true })] },
        { id: 154, status: 'ACTIVE', occupants: [person('Người cũ', { isSigner: true })] },
      ] }),
      room({ id: 102 }),
    ]);
    const [held, empty] = (await service.list(boss, { page: 1, limit: 20 })).data;

    expect(held.occupancy).toMatchObject({ contractId: 154, contractStatus: 'ACTIVE', signerName: 'Người cũ', occupantCount: 1 });
    expect(empty.occupancy).toBeNull();
  });

  it('ROOM-11, SCOPE-02: the manager query loads only HOLD/ACTIVE contracts, selects no CCCD field and keeps the building scope', async () => {
    const { service, prisma } = harness([]);
    await service.list(manager, { page: 1, limit: 20 });

    const args = (prisma.room.findMany.mock.calls[0] as unknown as [any])[0];
    expect(args.where.buildingId).toEqual({ in: [10, 12] });
    expect(args.include.contracts.where).toEqual({ status: { in: ['HOLD', 'ACTIVE'] } });
    expect(Object.keys(args.include.contracts.select.occupants.select).sort()).toEqual(['fullName', 'isSigner', 'moveOutDate', 'phone']);
  });
});
