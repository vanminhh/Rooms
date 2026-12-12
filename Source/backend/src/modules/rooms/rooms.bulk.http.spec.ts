import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { RoomsModule } from './rooms.module.js';

describe('ROOM-12 bulk room route', () => {
  let app: INestApplication;
  const users = new Map([[1, { id: 1, role: 'BOSS', isActive: true, mustChangePassword: false, passwordHash: 'test-boss' }],
    [2, { id: 2, role: 'MANAGER', isActive: true, mustChangePassword: false, passwordHash: 'test-manager' }]]);
  const tx: any = {
    $queryRaw: vi.fn(async () => []),
    building: { findUnique: vi.fn(async () => ({ id: 10, isActive: true })) },
    room: { findMany: vi.fn(async () => [{ code: 'OLD' }]), createManyAndReturn: vi.fn() },
  };
  const db: any = {
    user: { findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null) },
    building: { findMany: vi.fn(async () => [{ id: 10 }]) },
    $transaction: vi.fn(async (work: (client: any) => Promise<unknown>) => work(tx)),
  };
  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-room-bulk-secret-0123456789');
    const module = await Test.createTestingModule({ imports: [JwtModule.register({}), RoomsModule], providers: [TokenService,
      { provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: MustChangePasswordGuard },
      { provide: APP_GUARD, useClass: RolesGuard }] }).overrideProvider(PrismaService).useValue(db).compile();
    app = module.createNestApplication(); configureApp(app); await app.init();
  });
  afterAll(async () => { await app.close(); vi.unstubAllEnvs(); });
  beforeEach(() => { vi.clearAllMocks(); });
  async function post(id: 1 | 2, body: unknown) {
    const actor = users.get(id)!;
    const token = await app.get(TokenService).signAccessToken(actor as any);
    return inProcessHttp(app, 'POST', '/api/v1/rooms/bulk', body, { Authorization: `Bearer ${token}` });
  }

  it('ROOM-12: manager receives 403 before any database write', async () => {
    const response = await post(2, { buildingId: 10, rows: [{ code: '101', floor: 1, areaM2: 20 }] });
    expect(response.status).toBe(403);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('ROOM-12: HTTP response combines duplicate and field errors from all rows', async () => {
    const response = await post(1, { buildingId: 10, rows: [
      { code: '101', floor: 1, areaM2: 20 }, { code: '101', floor: 1, areaM2: 20 },
      { code: '102', floor: 1 }, { code: 'OLD', floor: 1, areaM2: 20 },
    ] });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: {
      'rows[0].code': expect.any(String), 'rows[1].code': expect.any(String),
      'rows[2].areaM2': expect.any(String), 'rows[3].code': 'Mã phòng đã có trong tòa (kể cả phòng đã khóa)',
    } } });
    expect(tx.room.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('ROOM-12: the actual DTO rejects 61 rooms and unknown top-level fields', async () => {
    for (const body of [
      { buildingId: 10, rows: Array.from({ length: 61 }, (_, i) => ({ code: String(i), floor: 1, areaM2: 20 })) },
      { buildingId: 10, rows: [{ code: '101', floor: 1, areaM2: 20 }], ignored: true },
    ]) {
      expect((await post(1, body)).status).toBe(400);
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('ROOM-12: a past effective date does not hide errors in other rows', async () => {
    const response = await post(1, { buildingId: 10, effectiveFrom: '2000-01-01', rows: [
      { code: '101', floor: 1, areaM2: 20 }, { code: '101', floor: 1 }, { code: 'OLD', floor: 1, areaM2: 20 },
    ] });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: {
      effectiveFrom: 'Ngày hiệu lực không được trước hôm nay', 'rows[0].code': expect.any(String),
      'rows[1].code': expect.any(String), 'rows[1].areaM2': expect.any(String), 'rows[2].code': expect.any(String),
    } } });
    expect(tx.room.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('ROOM-12: non-string effective dates do not hide row errors', async () => {
    for (const effectiveFrom of [null, 42, {}, []]) {
      const response = await post(1, { buildingId: 10, effectiveFrom, rows: [
        { code: '101', floor: 1 }, { code: 'OLD', floor: 1, areaM2: 20 },
      ] });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: {
        effectiveFrom: 'Ngày hiệu lực không hợp lệ', 'rows[0].areaM2': expect.any(String),
        'rows[1].code': expect.any(String),
      } } });
    }
    expect(tx.room.createManyAndReturn).not.toHaveBeenCalled();
  });
});
