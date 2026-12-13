import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';

// Only the Prisma database edge is fake; Nest guards, validation, controller, service,
// error filter, response interceptor, and real JWT signing/verifying remain active.
describe('BE-P2-11 · buildings HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  const records = new Map<number, any>();
  const users = new Map<number, any>([
    [1, { id: 1, role: 'BOSS', isActive: true, mustChangePassword: false }],
    [2, { id: 2, role: 'MANAGER', isActive: true, mustChangePassword: false }],
    [3, { id: 3, role: 'TENANT', isActive: true, mustChangePassword: false }],
  ]);
  const auditLog = { create: vi.fn(async ({ data }: any) => data) };
  const contracts: Array<{ buildingId: number; status: string }> = [];
  const viewingRows: Array<{ status: string; room: { buildingId: number } }> = [];
  const matchesBuildingWhere = (building: any, where: any) =>
    (where.managerId === undefined || building.managerId === where.managerId)
    && (where.id?.in === undefined || where.id.in.includes(building.id))
    && (where.isActive === undefined || building.isActive === where.isActive);
  const fakePrisma: any = {
    user: { findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null) },
    building: {
      findMany: vi.fn(async ({ where }: any) => [...records.values()].filter((b) => matchesBuildingWhere(b, where))),
      count: vi.fn(async ({ where }: any) => [...records.values()].filter((b) => matchesBuildingWhere(b, where) && (where.id?.not === undefined || b.id !== where.id.not)).length),
      findUnique: vi.fn(async ({ where }: any) => where.photoAssetId
        ? [...records.values()].find(row => row.photoAssetId === where.photoAssetId) ?? null : records.get(where.id) ?? null),
      create: vi.fn(async ({ data }: any) => { const row = { id: 10 + records.size, ...data, isActive: true, createdAt: new Date(), updatedAt: new Date(), manager: data.managerId ? users.get(data.managerId) : null }; records.set(row.id, row); return row; }),
      update: vi.fn(async ({ where, data }: any) => { const row = records.get(where.id); Object.assign(row, data); return row; }),
      updateMany: vi.fn(async ({ where, data }: any) => { const row = records.get(where.id); if (!row || row.isActive !== where.isActive) return { count: 0 }; Object.assign(row, data, { manager: users.get(data.managerId !== undefined ? data.managerId : row.managerId) ?? null }); return { count: 1 }; }),
    },
    contract: { count: vi.fn(async ({ where }: any) => contracts.filter((c) => c.buildingId === where.buildingId && where.status.in.includes(c.status)).length) },
    viewing: { findMany: vi.fn(async ({ where }: any) => viewingRows.filter((viewing) => where.status.in.includes(viewing.status) && where.room.buildingId.in.includes(viewing.room.buildingId))) },
    // Unlock calls syncRoomPrices (PRC-06): no rooms here, so nothing to sync.
    room: { findMany: vi.fn(async () => []), update: vi.fn() },
    roomPrice: { findMany: vi.fn(async () => []) },
    auditLog,
    $transaction: vi.fn(async (callback: any) => callback({
      $queryRaw: vi.fn(async () => []), user: fakePrisma.user, building: fakePrisma.building,
      auditLog, contract: fakePrisma.contract, viewing: fakePrisma.viewing,
      room: fakePrisma.room, roomPrice: fakePrisma.roomPrice,
    })),
    $disconnect: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'draft-only-test-secret-never-used-outside-this-process';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(fakePrisma).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = moduleRef.get(TokenService);
  });
  afterAll(async () => { await app.close(); delete process.env.JWT_SECRET; });
  beforeEach(() => { records.clear(); contracts.length = 0; viewingRows.length = 0; auditLog.create.mockClear(); });
  async function auth(id: number, role: 'BOSS' | 'MANAGER' | 'TENANT') {
    return `Bearer ${await tokens.signAccessToken({ id, role } as any)}`;
  }

  it('BLD-13/SCOPE-02: deletion preview and deletion are inaccessible to managers, tenants and anonymous callers', async () => {
    const before = fakePrisma.$transaction.mock.calls.length;
    for (const [id, role] of [[2, 'MANAGER'], [3, 'TENANT']] as const) {
      const token = await auth(id, role);
      await request(app.getHttpServer()).get('/api/v1/buildings/10/deletion-preview').set('Authorization', token).expect(403);
      await request(app.getHttpServer()).delete('/api/v1/buildings/10').set('Authorization', token).expect(403);
      await request(app.getHttpServer()).get('/api/v1/buildings/deletion-cleanups').set('Authorization', token).expect(403);
    }
    await request(app.getHttpServer()).get('/api/v1/buildings/10/deletion-preview').expect(401);
    await request(app.getHttpServer()).delete('/api/v1/buildings/10').expect(401);
    expect(fakePrisma.$transaction.mock.calls.length).toBe(before);
  });

  it('BLD-01, API-01/02: Boss POST returns 201 and one data envelope with uppercased code and defaults', async () => {
    const response = await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', await auth(1, 'BOSS')).send({ code: 'hn01', name: 'Tòa 1', address: 'Phố A', district: '', ward: 'Phường Ba Đình', waterMode: 'PER_M3', latitude: 21.034883, longitude: 105.787744 }).expect(201);
    expect(response.body.data).toMatchObject({ code: 'HN01', dueDays: 5, managerId: null, pendingViewingCount: 0 });
    expect(response.body.data).not.toHaveProperty('password');
  });
  it('API-02, BLD-07: list response has page metadata and an empty out-of-range page', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/buildings?page=2&limit=1').set('Authorization', await auth(1, 'BOSS')).expect(200);
    expect(response.body).toEqual({ data: [], meta: { page: 2, limit: 1, total: 0 } });
  });
  it('API-02, BLD-07: Boss list returns a building and its nonzero total', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa 1', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: true, createdAt: new Date(), updatedAt: new Date() });

    const response = await request(app.getHttpServer()).get('/api/v1/buildings?page=1&limit=1').set('Authorization', await auth(1, 'BOSS')).expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({ id: 10, code: 'HN01' });
    expect(response.body.meta).toEqual({ page: 1, limit: 1, total: 1 });
  });
  it('SCOPE-01, API-04: guest is unauthenticated and tenant is forbidden from building list', async () => {
    await request(app.getHttpServer()).get('/api/v1/buildings').expect(401);
    const response = await request(app.getHttpServer()).get('/api/v1/buildings').set('Authorization', await auth(3, 'TENANT')).expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
  it('BLD-01/02, API-04: unknown manager body fields fail validation while Boss receives 400', async () => {
    const response = await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', await auth(1, 'BOSS')).send({ code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', latitude: 21.034883, longitude: 105.787744, unexpected: true }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
    expect(response.body.error.fields.unexpected).toBeTruthy();
    expect(records.size).toBe(0);
  });
  it.each([
    ['buildings_code_key', 'buildings_code_key'],
    ["['code']", ['code']],
  ] as const)('BLD-06, API-04: duplicate building code target %s returns the validation API contract', async (_label, target) => {
    fakePrisma.building.create.mockRejectedValueOnce({
      code: 'P2002',
      meta: { target },
      message: 'duplicate key value violates unique constraint',
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/buildings')
      .set('Authorization', await auth(1, 'BOSS'))
      .send({ code: 'HN01', name: 'Tòa', address: 'A', district: '', ward: 'Phường Cầu Giấy', waterMode: 'PER_M3', latitude: 21.034883, longitude: 105.787744 })
      .expect(400);

    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_FAILED',
        message: expect.any(String),
        fields: { code: 'Mã tòa đã được sử dụng' },
      },
    });
    expect(records.size).toBe(0);
  });
  it('BLD-12: creation needs both coordinates and rejects out-of-range values', async () => {
    const base = { code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3' };
    const missing = await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', await auth(1, 'BOSS')).send(base).expect(400);
    expect(missing.body.error.fields).toMatchObject({ latitude: expect.any(String), longitude: expect.any(String) });
    await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', await auth(1, 'BOSS'))
      .send({ ...base, latitude: 91, longitude: 105 }).expect(400);
    expect(records.size).toBe(0);
  });

  it('BLD-01/12/D-66: Boss creates a current-ward address without an old district', async () => {
    const response = await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', await auth(1, 'BOSS'))
      .send({ code: 'HN02', name: 'Tòa mới', address: '326 Nguyễn Huy Tưởng', ward: 'Phường Thanh Xuân',
        waterMode: 'PER_M3', latitude: 21.001, longitude: 105.802 }).expect(201);
    expect(response.body.data).toMatchObject({ ward: 'Phường Thanh Xuân', district: '', latitude: 21.001, longitude: 105.802 });
  });

  it('BLD-01/D-66: rejects an old, unknown or non-Hanoi ward and a district on a new building', async () => {
    const base = { code: 'HN02', name: 'Tòa mới', address: '1 phố', ward: 'Phường Cầu Giấy',
      waterMode: 'PER_M3', latitude: 21.03, longitude: 105.79 };
    const token = await auth(1, 'BOSS');
    for (const [body, field] of [
      [{ ...base, ward: 'Dịch Vọng' }, 'ward'],
      [{ ...base, ward: 'Phường Bến Nghé' }, 'ward'],
      [{ ...base, ward: 'Phường Không Có' }, 'ward'],
      [{ ...base, district: 'Cầu Giấy' }, 'district'],
    ] as const) {
      const response = await request(app.getHttpServer()).post('/api/v1/buildings').set('Authorization', token).send(body).expect(400);
      expect(response.body.error.fields[field]).toBeTruthy();
    }
    expect(records.size).toBe(0);
  });

  it('BLD-12/D-66: an address change requires both confirmed coordinates; unrelated edits preserve the old address', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'Cầu Giấy', ward: 'Dịch Vọng', waterMode: 'PER_M3',
      dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: true,
      latitude: null, longitude: null, photoUrl: null, photoPublicId: null, photoAssetId: null, createdAt: new Date(), updatedAt: new Date() });
    const token = await auth(1, 'BOSS');
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ description: 'Mô tả' }).expect(200);
    expect(records.get(10)).toMatchObject({ address: 'A', ward: 'Dịch Vọng', district: 'Cầu Giấy', latitude: null, longitude: null });
    for (const body of [{ address: 'B' }, { ward: 'Phường Cầu Giấy' }, { district: '' }]) {
      const failed = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token).send(body).expect(400);
      expect(failed.body.error.fields).toMatchObject({ latitude: expect.any(String), longitude: expect.any(String) });
      expect(records.get(10)).toMatchObject({ address: 'A', ward: 'Dịch Vọng', district: 'Cầu Giấy' });
    }
    const oldWard = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ address: 'B', district: '', latitude: 21.03, longitude: 105.79 }).expect(400);
    expect(oldWard.body.error.fields.ward).toBeTruthy();
    const oldDistrict = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ ward: 'Phường Cầu Giấy', latitude: 21.03, longitude: 105.79 }).expect(400);
    expect(oldDistrict.body.error.fields.district).toBeTruthy();
    const saved = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ address: 'B', ward: 'Phường Cầu Giấy', district: '', latitude: 21.03, longitude: 105.79 }).expect(200);
    expect(saved.body.data).toMatchObject({ address: 'B', ward: 'Phường Cầu Giấy', district: '', latitude: 21.03, longitude: 105.79 });
  });

  it('BLD-12/D-66: a stale tab cannot replace the location of a newer address', async () => {
    const currentTime = new Date('2026-12-12T10:00:01.000Z');
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'Địa chỉ B', district: '', ward: 'Phường Cầu Giấy', waterMode: 'PER_M3',
      dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: true,
      latitude: 21.04, longitude: 105.8, photoUrl: null, photoPublicId: null, photoAssetId: null, createdAt: new Date(), updatedAt: currentTime });
    const token = await auth(1, 'BOSS');
    const stale = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ latitude: 21.03, longitude: 105.79, expectedUpdatedAt: '2026-12-12T10:00:00.000Z' }).expect(409);
    expect(stale.body.error.code).toBe('CONFLICT_STATE');
    expect(stale.body.error.fields.version).toBeTruthy();
    expect(records.get(10)).toMatchObject({ address: 'Địa chỉ B', latitude: 21.04, longitude: 105.8 });
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ description: 'Mô tả cũ', expectedUpdatedAt: '2026-12-12T10:00:00.000Z' }).expect(409);
    expect(records.get(10).description).toBeNull();
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', token)
      .send({ latitude: 21.03, longitude: 105.79, expectedUpdatedAt: currentTime.toISOString() }).expect(200);
    expect(Number(records.get(10).latitude)).toBe(21.03);
  });

  it('BLD-12: partial coordinates fail and managers cannot edit location or image', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3',
      dueDays: 5, managerId: 2, manager: users.get(2), amenities: [], description: null, isActive: true,
      latitude: null, longitude: null, photoUrl: null, photoPublicId: null, photoAssetId: null, createdAt: new Date(), updatedAt: new Date() });
    const partial = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS'))
      .send({ latitude: 21.034883 }).expect(400);
    expect(partial.body.error.fields.longitude).toBeTruthy();
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(2, 'MANAGER'))
      .send({ latitude: 21, longitude: 105 }).expect(403);
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(2, 'MANAGER'))
      .send({ photo: null }).expect(403);
    await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS'))
      .send({ latitude: 21.034883, longitude: 105.787744 }).expect(200);
  });

  it('BLD-12/FILE-02: verified replacement is saved before the old asset is removed', async () => {
    vi.stubEnv('CLOUDINARY_URL', 'cloudinary://test-key:test-secret@rooms-test');
    const address = (url: string | URL | Request) => typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    const fetchMock = vi.fn(async (url: string | URL | Request) => address(url).includes('/resources/')
      ? new Response(JSON.stringify({ asset_id: 'new-asset', public_id: 'buildings/new', asset_folder: 'buildings',
        version: 10, format: 'jpg', resource_type: 'image', type: 'upload' }), { status: 200 })
      : new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3',
        dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: true,
        latitude: null, longitude: null, photoUrl: 'https://example.test/old.jpg', photoPublicId: 'buildings/old',
        photoAssetId: 'old-asset', createdAt: new Date(), updatedAt: new Date() });
      const response = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS'))
        .send({ photo: { assetId: 'new-asset', publicId: 'buildings/new', version: 10, format: 'jpg' } }).expect(200);
      expect(response.body.data.photoUrl).toBe('https://res.cloudinary.com/rooms-test/image/upload/v10/buildings/new.jpg');
      expect(records.get(10).photoAssetId).toBe('new-asset');
      expect(fetchMock.mock.calls.some(([url]) => address(url).includes('/image/destroy'))).toBe(true);
      expect(JSON.stringify(response.body)).not.toContain('new-asset');
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
  it('BLD-02, SCOPE-02: manager sees only assigned active buildings and cannot change address', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: 2, manager: users.get(2), amenities: [], description: null, isActive: true, createdAt: new Date(), updatedAt: new Date() });
    const denied = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(2, 'MANAGER')).send({ address: 'B' }).expect(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');
    expect(records.get(10).address).toBe('A');
  });

  it('BLD-06, VIEW-13: Boss locks through PATCH, response preserves pending viewing count and audit', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: 2, manager: users.get(2), amenities: [], description: null, isActive: true, createdAt: new Date(), updatedAt: new Date() });
    viewingRows.push({ status: 'NEW', room: { buildingId: 10 } }, { status: 'CONFIRMED', room: { buildingId: 10 } }, { status: 'WON', room: { buildingId: 10 } });
    const response = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS')).send({ isActive: false }).expect(200);
    expect(response.body.data).toMatchObject({ isActive: false, managerId: null, pendingViewingCount: 2 });
    expect(auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'building.manager_change', before: { managerId: 2 }, after: { managerId: null }, actorId: 1 }) }));
  });

  it('BLD-06: HOLD and ACTIVE contracts reject lock without partial updates or audit', async () => {
    for (const status of ['HOLD', 'ACTIVE']) {
      records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: true, createdAt: new Date(), updatedAt: new Date() });
      contracts.push({ buildingId: 10, status });
      const response = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS')).send({ isActive: false }).expect(409);
      expect(response.body.error.code).toBe('CONFLICT_STATE');
      expect(records.get(10).isActive).toBe(true);
      expect(auditLog.create).not.toHaveBeenCalled();
      contracts.pop();
      records.clear();
    }
  });

  it('BLD-06, D-P23-2: unlock and assign manager in one PATCH; active manager appears in result', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: null, manager: null, amenities: [], description: null, isActive: false, createdAt: new Date(), updatedAt: new Date() });
    const response = await request(app.getHttpServer()).patch('/api/v1/buildings/10').set('Authorization', await auth(1, 'BOSS')).send({ isActive: true, managerId: 2 }).expect(200);
    expect(response.body.data).toMatchObject({ isActive: true, managerId: 2, manager: { id: 2 } });
    expect(records.get(10)).toMatchObject({ isActive: true, managerId: 2 });
  });

  it('BLD-07, SCOPE-02: Boss can include a locked building while manager scope never lists it', async () => {
    records.set(10, { id: 10, code: 'HN01', name: 'Tòa', address: 'A', district: 'B', ward: 'C', waterMode: 'PER_M3', dueDays: 5, managerId: 2, manager: users.get(2), amenities: [], description: null, isActive: false, createdAt: new Date(), updatedAt: new Date() });
    const bossResponse = await request(app.getHttpServer()).get('/api/v1/buildings?includeInactive=true').set('Authorization', await auth(1, 'BOSS')).expect(200);
    expect(bossResponse.body.data).toHaveLength(1);
    const managerResponse = await request(app.getHttpServer()).get('/api/v1/buildings').set('Authorization', await auth(2, 'MANAGER')).expect(200);
    expect(managerResponse.body.data).toEqual([]);
  });
});
