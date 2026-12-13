import 'reflect-metadata';
import { RoomsService } from './rooms.service.js';
import { todayHanoi, formatDateOnly, addDays } from '../../common/date/today.js';

const boss: any = { id: 1, role: 'BOSS', buildingIds: null, mustChangePassword: false };
const manager: any = { id: 2, role: 'MANAGER', buildingIds: [10], mustChangePassword: false };
const row = (code: string, extra: Record<string, unknown> = {}) => ({ code, floor: 1, areaM2: 25, ...extra });

// The database boundary is a serialized, rollback-capable fixture. It exercises
// the real service and pricing helper, but does not claim real PostgreSQL lock coverage.
function fixture() {
  const state: any = { building: { id: 10, isActive: true }, rooms: [], prices: [], audits: [], keys: [], failAudit: false };
  let tail = Promise.resolve();
  const tx: any = {
    $queryRaw: vi.fn(async () => [{ id: 10 }]),
    pricingIdempotencyKey: {
      findUnique: vi.fn(async ({ where }: any) => state.keys.find((item: any) =>
        Object.entries(where.actorId_route_key).every(([key, value]) => item[key] === value)) ?? null),
      create: vi.fn(async ({ data }: any) => { state.keys.push({ ...data, responseJson: JSON.parse(JSON.stringify(data.responseJson)) }); }),
      delete: vi.fn(async ({ where }: any) => { state.keys = state.keys.filter((item: any) =>
        !Object.entries(where.actorId_route_key).every(([key, value]) => item[key] === value)); }),
    },
    $executeRaw: vi.fn(async (sql: { values: number[] }) => {
      for (let i = 0; i < sql.values.length; i += 2) {
        const room = state.rooms.find((item: any) => item.id === sql.values[i]);
        if (room) room.price = sql.values[i + 1];
      }
    }),
    building: { findUnique: vi.fn(async ({ where }: any) => where.id === state.building?.id ? state.building : null) },
    room: {
      count: vi.fn(async ({ where }: any) => state.rooms.filter((item: any) => where.id.in.includes(item.id)).length),
      findMany: vi.fn(async ({ where }: any) => where.code
        ? state.rooms.filter((item: any) => item.buildingId === where.buildingId && where.code.in.includes(item.code)).map(({ code }: any) => ({ code }))
        : state.rooms.filter((item: any) => where.id.in.includes(item.id)).map((item: any) => ({ ...item, images: [], contracts: [] }))),
      createManyAndReturn: vi.fn(async ({ data }: any) => data.map((item: any) => {
        const room = { id: 100 + state.rooms.length, ...item, areaM2: Number(item.areaM2), price: null,
          roomTypes: item.roomTypes ?? [], roomType: item.roomType ?? null, hasBalcony: item.hasBalcony ?? null,
          hasWindow: item.hasWindow ?? null, petsAllowed: item.petsAllowed ?? null, underMaintenance: false, isActive: true };
        state.rooms.push(room);
        return { id: room.id, code: room.code };
      }).reverse()),
    },
    roomPrice: {
      createManyAndReturn: vi.fn(async ({ data }: any) => data.map((item: any) => {
        const price = { id: 300 + state.prices.length, ...item };
        state.prices.push(price);
        return { id: price.id, roomId: price.roomId, price: price.price };
      })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const selected = state.prices.filter((item: any) => where.id.in.includes(item.id) && item.status === where.status);
        selected.forEach((item: any) => Object.assign(item, data));
        return { count: selected.length };
      }),
    },
    auditLog: { createMany: vi.fn(async ({ data }: any) => {
      if (state.failAudit) throw new Error('audit failed');
      state.audits.push(...data);
      return { count: data.length };
    }) },
  };
  const prisma: any = {
    room: tx.room,
    $transaction: vi.fn((work: (client: any) => Promise<unknown>) => {
      const result = tail.then(async () => {
        const snapshot = structuredClone({ rooms: state.rooms, prices: state.prices, audits: state.audits, keys: state.keys });
        try { return await work(tx); } catch (error) { Object.assign(state, snapshot); throw error; }
      });
      tail = result.then(() => undefined, () => undefined);
      return result;
    }),
  };
  return { service: new RoomsService(prisma), state, tx, prisma };
}

describe('ROOM-12 bulk room creation', () => {
  it('PRC-04: creates rooms and approved prices with proposal/approval audits in one transaction', async () => {
    const f = fixture();
    const result = await f.service.createMany(boss, { buildingId: 10, rows: [
      row('101', { price: 2_500_000 }), row('102'), row('103', { price: 3_000_000, hasWindow: false }),
    ] }, '127.0.0.1');
    expect(result.created.map(room => [room.code, room.price])).toEqual([
      ['101', 2_500_000], ['102', null], ['103', 3_000_000],
    ]);
    expect(result.prices).toHaveLength(2);
    expect(f.state.prices).toEqual(expect.arrayContaining([
      expect.objectContaining({ roomId: result.created[0].id, price: 2_500_000, status: 'APPROVED', reviewedById: 1 }),
      expect.objectContaining({ roomId: result.created[2].id, price: 3_000_000, status: 'APPROVED', reviewedById: 1 }),
    ]));
    expect(f.state.audits.map((item: any) => item.action)).toEqual(['price.propose', 'price.approve', 'price.propose', 'price.approve']);
    expect(f.state.audits[0]).toMatchObject({ actorId: 1, ip: '127.0.0.1', after: { effectiveFrom: formatDateOnly(todayHanoi()), status: 'PENDING' } });
    expect(f.prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('PRC-06: a future approved price does not become the current room price early', async () => {
    const f = fixture();
    const effectiveFrom = formatDateOnly(addDays(todayHanoi(), 1));
    const result = await f.service.createMany(boss, { buildingId: 10, rows: [row('101', { price: 2_500_000 })], effectiveFrom });
    expect(result.created[0].price).toBeNull();
    expect(f.state.prices[0]).toMatchObject({ status: 'APPROVED', effectiveFrom: addDays(todayHanoi(), 1) });
    expect(f.tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('ROOM-12: returns duplicate and invalid-field errors for all rows without creating anything', async () => {
    const f = fixture();
    f.state.rooms.push({ id: 4, buildingId: 10, code: 'LOCKED', isActive: false });
    await expect(f.service.createMany(boss, { buildingId: 10, rows: [
      row('101'), row('101'), { code: '102', floor: 1 }, row('LOCKED'),
    ] })).rejects.toMatchObject({ response: { code: 'VALIDATION_FAILED', fields: {
      'rows[0].code': expect.any(String), 'rows[1].code': expect.any(String),
      'rows[2].areaM2': expect.any(String), 'rows[3].code': 'Mã phòng đã có trong tòa (kể cả phòng đã khóa)',
    } } });
    expect(f.state.rooms).toHaveLength(1);
    expect(f.tx.room.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('ROOM-12: permits 60 rows in bounded database operations and rejects 61', async () => {
    const f = fixture();
    const rows = Array.from({ length: 60 }, (_, i) => row(String(i + 1), { price: 2_500_000 }));
    const result = await f.service.createMany(boss, { buildingId: 10, rows });
    expect(result.created).toHaveLength(60);
    expect(result.prices).toHaveLength(60);
    expect(f.tx.room.createManyAndReturn).toHaveBeenCalledOnce();
    expect(f.tx.roomPrice.createManyAndReturn).toHaveBeenCalledOnce();
    expect(f.tx.$executeRaw).toHaveBeenCalledOnce();
    expect(f.tx.auditLog.createMany).toHaveBeenCalledOnce();
    await expect(f.service.createMany(boss, { buildingId: 10, rows: [...rows, row('61')] })).rejects.toMatchObject({ status: 400 });
  });

  it('ROOM-12: rolls back all rooms and prices when auditing fails', async () => {
    const f = fixture();
    f.state.failAudit = true;
    await expect(f.service.createMany(boss, { buildingId: 10, rows: [row('101', { price: 2_500_000 })] })).rejects.toThrow('audit failed');
    expect(f.state.rooms).toEqual([]);
    expect(f.state.prices).toEqual([]);
    expect(f.state.audits).toEqual([]);
  });

  it('ROOM-12: rejects manager, missing/locked buildings and dates before today', async () => {
    const f = fixture();
    await expect(f.service.createMany(manager, { buildingId: 10, rows: [row('101')] })).rejects.toMatchObject({ status: 403 });
    await expect(f.service.createMany(boss, { buildingId: 99, rows: [row('101')] })).rejects.toMatchObject({ status: 404 });
    f.state.building.isActive = false;
    await expect(f.service.createMany(boss, { buildingId: 10, rows: [row('101')] })).rejects.toMatchObject({ status: 409 });
    f.state.building.isActive = true;
    await expect(f.service.createMany(boss, { buildingId: 10, rows: [row('101')], effectiveFrom: formatDateOnly(addDays(todayHanoi(), -1)) })).rejects.toMatchObject({ status: 400 });
  });

  it('ROOM-12: competing requests for the same code yield one complete batch in the serialized fixture', async () => {
    const f = fixture();
    const result = await Promise.allSettled([
      f.service.createMany(boss, { buildingId: 10, rows: [row('101'), row('102')] }),
      f.service.createMany(boss, { buildingId: 10, rows: [row('101'), row('103')] }),
    ]);
    expect(result.map(item => item.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(f.state.rooms.map((item: any) => item.code)).toEqual(['101', '102']);
  });

  it('API-05: replay returns the first result even after midnight and building lock; a different body conflicts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-12T16:59:00Z'));
      const f = fixture();
      const dto = { buildingId: 10, rows: [row('101', { price: 2_500_000 })], effectiveFrom: '2026-12-12' };
      const first = await f.service.createMany(boss, dto, undefined, 'batch-key');
      expect(f.state.keys).toHaveLength(1);
      f.state.building.isActive = false;
      vi.setSystemTime(new Date('2026-12-12T17:01:00Z'));
      const replay = await f.service.createMany(boss, dto, undefined, 'batch-key');
      expect(replay).toEqual(JSON.parse(JSON.stringify(first)));
      expect(f.state.rooms).toHaveLength(1);
      expect(f.state.prices).toHaveLength(1);
      await expect(f.service.createMany(boss, { ...dto, rows: [row('102')] }, undefined, 'batch-key'))
        .rejects.toMatchObject({ status: 409 });
      expect(f.state.rooms).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });

  it('API-05: a failed transaction stores no replay key and can be retried', async () => {
    const f = fixture(); f.state.failAudit = true;
    const dto = { buildingId: 10, rows: [row('101', { price: 2_500_000 })] };
    await expect(f.service.createMany(boss, dto, undefined, 'batch-key')).rejects.toThrow('audit failed');
    expect(f.state.keys).toEqual([]);
    expect(f.state.rooms).toEqual([]);
    f.state.failAudit = false;
    await expect(f.service.createMany(boss, dto, undefined, 'batch-key')).resolves.toMatchObject({ created: [{ code: '101' }] });
  });
});
