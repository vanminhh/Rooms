import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BuildingsService } from './buildings.service.js';
import { CreateBuildingDto } from './dto/buildings.dto.js';
import { todayHanoi } from '../../common/date/today.js';
import { hashNestedRequest } from '../pricing/pricing-idempotency.js';

const boss: any = { id: 1, role: 'BOSS', buildingIds: null, mustChangePassword: false };
const base: any = { code: 'CG02', name: 'New building', address: 'Street', district: '', ward: 'Phường Cầu Giấy', waterMode: 'PER_M3', latitude: 21.034883, longitude: 105.787744 };
const electric = { kind: 'ELECTRIC' as const, tiers: [
  { tierNo: 1, upTo: 50, unitPrice: 3000 }, { tierNo: 2, upTo: null, unitPrice: 3500 },
] };
const water = { kind: 'WATER' as const, tiers: [{ tierNo: 1, upTo: null, unitPrice: 15000 }] };

function fixture() {
  const state: any = { buildings: [], services: [], rates: [], tiers: [], overrides: [], audits: [], keys: [], failAudit: false };
  const tx: any = {
    $queryRaw: vi.fn(async () => []),
    buildingSetting: { createMany: vi.fn(async ({ data }: any) => { state.overrides.push(...data); return { count: data.length }; }) },
    pricingIdempotencyKey: {
      findUnique: vi.fn(async ({ where }: any) => state.keys.find((item: any) =>
        Object.entries(where.actorId_route_key).every(([key, value]) => item[key] === value)) ?? null),
      create: vi.fn(async ({ data }: any) => { state.keys.push({ ...data, responseJson: JSON.parse(JSON.stringify(data.responseJson)) }); }),
      delete: vi.fn(async ({ where }: any) => { state.keys = state.keys.filter((item: any) =>
        !Object.entries(where.actorId_route_key).every(([key, value]) => item[key] === value)); }),
    },
    building: { create: vi.fn(async ({ data }: any) => {
      const row = { ...data, latitude: data.latitude == null ? null : Number(data.latitude), longitude: data.longitude == null ? null : Number(data.longitude),
        id: 10, isActive: data.isActive ?? true, manager: null, _count: { rooms: 0 }, createdAt: new Date(), updatedAt: new Date() };
      state.buildings.push(row); return row;
    }), findUnique: vi.fn(async ({ where }: any) => state.buildings.find((row: any) => row.id === where.id) ?? null) },
    service: { createManyAndReturn: vi.fn(async ({ data }: any) => data.map((item: any) => {
      const row = { id: 100 + state.services.length, ...item }; state.services.push(row); return row;
    }).reverse()) },
    ratePlan: {
      createManyAndReturn: vi.fn(async ({ data }: any) => data.map((item: any) => {
        const row = { id: 200 + state.rates.length, ...item }; state.rates.push(row); return { id: row.id, kind: row.kind, serviceId: row.serviceId };
      }).reverse()),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const rows = state.rates.filter((item: any) => where.id.in.includes(item.id) && item.status === where.status);
        rows.forEach((item: any) => Object.assign(item, data)); return { count: rows.length };
      }),
    },
    rateTier: { createMany: vi.fn(async ({ data }: any) => { state.tiers.push(...data); return { count: data.length }; }) },
    auditLog: { createMany: vi.fn(async ({ data }: any) => {
      if (state.failAudit) throw new Error('audit failed'); state.audits.push(...data); return { count: data.length };
    }) },
    viewing: { findMany: vi.fn(async () => []) },
  };
  const prisma: any = { ...tx, $transaction: vi.fn(async (work: (client: any) => Promise<unknown>) => {
    const snapshot = structuredClone({ buildings: state.buildings, services: state.services, rates: state.rates, tiers: state.tiers, overrides: state.overrides, audits: state.audits, keys: state.keys });
    try { return await work(tx); } catch (error) { Object.assign(state, snapshot); throw error; }
  }) };
  return { service: new BuildingsService(prisma, { log: vi.fn() } as any), prisma, tx, state };
}

describe('BLD-10 / RATE-07 explicit building setup', () => {
  it('creates services, current-day approved prices and audits in the building transaction', async () => {
    const f = fixture();
    const result = await f.service.create(boss, { ...base, services: [
      { name: 'Wifi', unit: 'ROOM', unitPrice: 120000 },
      { name: 'Rác', unit: 'PERSON' },
      { name: 'Xe máy', unit: 'VEHICLE', unitPrice: 200000 },
    ], utilityRates: [electric, water] }, '127.0.0.1');
    expect(result.setup?.services.map(item => [item.name, item.ratePlanId === null])).toEqual([
      ['Wifi', false], ['Rác', true], ['Xe máy', false],
    ]);
    expect(result.setup?.utilityRates.map(item => item.kind)).toEqual(['ELECTRIC', 'WATER']);
    expect(f.state.rates).toHaveLength(4);
    expect(f.state.rates.every((item: any) => item.status === 'APPROVED' && item.reviewedById === 1 && +item.effectiveFrom === +todayHanoi())).toBe(true);
    expect(f.state.tiers).toHaveLength(5);
    expect(f.state.audits.map((item: any) => item.action)).toEqual(Array(4).fill(['price.propose', 'price.approve']).flat());
    expect(f.prisma.$transaction).toHaveBeenCalledOnce();
    expect(f.tx.building.findUnique).not.toHaveBeenCalled();
  });

  it('BLD-10: duplicate service names and invalid utility tiers roll back the building', async () => {
    for (const payload of [
      { services: [{ name: 'Wifi', unit: 'ROOM' }, { name: 'Wifi', unit: 'PERSON' }] },
      { utilityRates: [{ kind: 'ELECTRIC', tiers: [{ tierNo: 1, upTo: 20, unitPrice: 1 }, { tierNo: 2, upTo: 10, unitPrice: 1 }, { tierNo: 3, upTo: null, unitPrice: 1 }] }] },
      { utilityRates: [water, water] },
    ]) {
      const f = fixture();
      await expect(f.service.create(boss, { ...base, ...payload })).rejects.toMatchObject({ status: 400 });
      expect(f.state.buildings).toEqual([]);
      expect(f.state.services).toEqual([]);
      expect(f.state.rates).toEqual([]);
    }
  });

  it('BLD-10/AUD-01: an audit failure rolls back the building, services, prices and tiers', async () => {
    const f = fixture(); f.state.failAudit = true;
    await expect(f.service.create(boss, { ...base, services: [{ name: 'Wifi', unit: 'ROOM', unitPrice: 1 }] })).rejects.toThrow('audit failed');
    expect(f.state.buildings).toEqual([]);
    expect(f.state.services).toEqual([]);
    expect(f.state.rates).toEqual([]);
    expect(f.state.tiers).toEqual([]);
  });

  it('BLD-10: the old building-create body still works and managers cannot create', async () => {
    const f = fixture();
    const result = await f.service.create(boss, base);
    expect(result).not.toHaveProperty('setup');
    await expect(f.service.create({ ...boss, role: 'MANAGER' }, base)).rejects.toMatchObject({ status: 403 });
  });

  it('BLD-10: DTO rejects a server-side source id and invalid service values', async () => {
    for (const extra of [{ fromBuildingId: 2 }, { services: [{ name: 'Wifi', unit: 'ROOM', unitPrice: -1 }] }]) {
      const errors = await validate(plainToInstance(CreateBuildingDto, { ...base, ...extra }), { whitelist: true, forbidNonWhitelisted: true });
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('API-05: replays the saved setup once and rejects a different body under the same key', async () => {
    const f = fixture();
    const dto = { ...base, services: [{ name: 'Wifi', unit: 'ROOM' as const, unitPrice: 100000 }], utilityRates: [electric] };
    const first = await f.service.create(boss, dto, undefined, 'building-key');
    const replay = await f.service.create(boss, { ...dto, services: [{ unitPrice: 100000, unit: 'ROOM' as const, name: 'Wifi' }] }, undefined, 'building-key');
    expect(replay).toEqual(JSON.parse(JSON.stringify(first)));
    expect(f.state.buildings).toHaveLength(1);
    expect(f.state.rates).toHaveLength(2);
    expect(f.state.audits).toHaveLength(4);
    await expect(f.service.create(boss, { ...dto, name: 'Other' }, undefined, 'building-key')).rejects.toMatchObject({ status: 409 });
    expect(f.state.buildings).toHaveLength(1);
  });

  it('API-05/D-66: replays an already-created legacy address but rejects a new legacy-address request', async () => {
    const f = fixture();
    const legacy = { ...base, district: 'Cầu Giấy', ward: 'Dịch Vọng' };
    const response = { id: 33, code: 'CG02', ward: 'Dịch Vọng', district: 'Cầu Giấy' };
    f.state.keys.push({ actorId: boss.id, route: 'POST /buildings', key: 'old-key',
      requestHash: hashNestedRequest(legacy), responseJson: response, expiresAt: new Date(Date.now() + 3600_000) });
    f.tx.building.findUnique.mockResolvedValueOnce({ id: 33 });
    await expect(f.service.create(boss, legacy, undefined, 'old-key')).resolves.toEqual(response);
    await expect(f.service.create(boss, legacy, undefined, 'new-key')).rejects.toMatchObject({ status: 400 });
    expect(f.state.buildings).toEqual([]);
  });

  it('API-05/D-71: replay of a deleted building conflicts instead of recreating it', async () => {
    const f = fixture();
    await f.service.create(boss, base, undefined, 'deleted-key');
    f.state.buildings = [];
    await expect(f.service.create(boss, base, undefined, 'deleted-key')).rejects.toMatchObject({ status: 409 });
    expect(f.state.buildings).toEqual([]);
  });

  it('API-05: a failed setup writes neither the building nor the replay key', async () => {
    const f = fixture(); f.state.failAudit = true;
    const dto = { ...base, services: [{ name: 'Wifi', unit: 'ROOM' as const, unitPrice: 1 }] };
    await expect(f.service.create(boss, dto, undefined, 'building-key')).rejects.toThrow('audit failed');
    expect(f.state.keys).toEqual([]);
    expect(f.state.buildings).toEqual([]);
    f.state.failAudit = false;
    await expect(f.service.create(boss, dto, undefined, 'building-key')).resolves.toMatchObject({ code: 'CG02' });
  });

  it('BLD-10/A-54: explicit overrides are validated, saved and audited with the new building', async () => {
    const f = fixture();
    const bank = { bankBin: '970436', bankName: 'VCB', accountNo: '1234', accountName: 'ROOMS' };
    const result = await f.service.create(boss, { ...base, settingOverrides: [
      { key: 'bank_account', value: bank }, { key: 'default_contact', value: { phone: '0900000001' } },
    ] });
    expect(result.setup?.overrides).toEqual(['bank_account', 'default_contact']);
    expect(f.state.overrides).toEqual([
      { buildingId: 10, key: 'bank_account', value: bank, updatedById: 1 },
      { buildingId: 10, key: 'default_contact', value: { phone: '0900000001' }, updatedById: 1 },
    ]);
    expect(f.state.audits.map((item: any) => item.action)).toEqual(['settings.change', 'settings.change']);
    for (const audit of f.state.audits) {
      expect(audit.before).toMatchObject({ buildingId: 10, key: audit.after.key, value: null });
      expect(audit.after).toMatchObject({ buildingId: 10 });
    }
  });

  it('BLD-10/A-54: invalid or duplicate overrides roll the entire new building back', async () => {
    for (const settingOverrides of [
      [{ key: 'webhook', value: {} }],
      [{ key: 'bank_account', value: { bankBin: 'bad' } }],
      [{ key: 'default_contact', value: {} }, { key: 'default_contact', value: {} }],
    ]) {
      const f = fixture();
      await expect(f.service.create(boss, { ...base, settingOverrides } as any)).rejects.toMatchObject({ status: 400 });
      expect(f.state.buildings).toEqual([]);
      expect(f.state.overrides).toEqual([]);
    }
  });
});
