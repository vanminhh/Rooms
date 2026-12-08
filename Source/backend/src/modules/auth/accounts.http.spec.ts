import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { JwtModule } from '@nestjs/jwt';
import request from 'supertest';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AccountsController } from './accounts.controller.js';
import { AuditService } from '../audit/audit.service.js';
import { AccountsService } from './accounts.service.js';
import { OtpService } from './otp.service.js';
import { TokenService } from './token.service.js';

// D-52, ACC-01..ACC-03 over HTTP. Only the database is faked; Nest routing, DTO validation, guards, the error filter and
// the service are real. Expected values come from docs/spec/10-auth.md (ACC-*) and 01-architecture (API conventions).
describe('ACC-01..ACC-03 accounts HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  const guest = {
    id: 37, role: 'GUEST', phone: '0912345678', fullName: 'Khách Một', email: 'khach@gmail.com', emailVerifiedAt: new Date(),
    passwordHash: '!google-only-account', googleSub: 'g-secret-sub', googleEmail: 'khach@gmail.com', isActive: true,
    mustChangePassword: false, locale: 'vi', contactPhone: null, zaloUrl: null, facebookUrl: null, lastLoginAt: null,
    createdAt: new Date('2026-11-01T00:00:00Z'), managedBuildings: [], contracts: [], _count: { viewingsOwned: 2 },
  };
  const users = new Map<number, any>([
    [1, { id: 1, role: 'BOSS', isActive: true, mustChangePassword: false }],
    [2, { id: 2, role: 'MANAGER', isActive: true, mustChangePassword: false }],
    [3, { id: 3, role: 'TENANT', isActive: true, mustChangePassword: false }],
    [37, guest],
  ]);
  const db: any = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null),
      findMany: vi.fn(async () => [guest]),
      count: vi.fn(async () => 1),
    },
    building: { findMany: vi.fn(async () => []) },
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'draft-only-accounts-http-secret-0123456789';
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AccountsController],
      providers: [AccountsService, TokenService, { provide: PrismaService, useValue: db },
        { provide: AuditService, useValue: { log: vi.fn() } }, { provide: OtpService, useValue: { lock: vi.fn(), send: vi.fn() } },
        { provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: MustChangePasswordGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
    }).compile();
    app = moduleRef.createNestApplication(); configureApp(app); await app.init(); tokens = moduleRef.get(TokenService);
  });
  afterAll(async () => { await app.close(); delete process.env.JWT_SECRET; });
  beforeEach(() => { db.user.findMany.mockClear(); });

  const bearer = async (id: number, role: 'BOSS' | 'MANAGER' | 'TENANT') => `Bearer ${await tokens.signAccessToken({ id, role } as never)}`;
  const get = (path: string) => request(app.getHttpServer()).get('/api/v1/accounts' + path);
  const patch = async (body: unknown, role: 'BOSS' | 'MANAGER' = 'BOSS') =>
    request(app.getHttpServer()).patch('/api/v1/accounts/37').set('Authorization', await bearer(role === 'BOSS' ? 1 : 2, role)).send(body as object);

  it('ACC-04 / BLD-04: rejects an invalid public contact phone on its own field', async () => {
    const response = await inProcessHttp(app, 'PATCH', '/api/v1/accounts/37', { contactPhone: 'invalid' }, {
      Authorization: await bearer(1, 'BOSS'),
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: { contactPhone: expect.any(String) } } });
  });

  it('ACC-01: no token -> 401; a manager and a tenant -> 403 FORBIDDEN, the list is never read', async () => {
    expect((await get('')).status).toBe(401);
    for (const [id, role] of [[2, 'MANAGER'], [3, 'TENANT']] as const) {
      const res = await get('').set('Authorization', await bearer(id, role));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect((await get('/37').set('Authorization', await bearer(id, role))).status).toBe(403);
    }
    expect(db.user.findMany).not.toHaveBeenCalled();
  });

  it('ACC-02 / ACC-12: the Boss gets the six-column rows in the list envelope, not cached', async () => {
    const res = await get('?q=0912').set('Authorization', await bearer(1, 'BOSS'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [{ id: 37, phone: '0912345678', email: 'khach@gmail.com', emailVerified: true, fullName: 'Khách Một', place: null }],
      meta: { page: 1, limit: 20, total: 1 },
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('ACC-02: the detail never carries the password hash or google_sub', async () => {
    const res = await get('/37').set('Authorization', await bearer(1, 'BOSS'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 37, role: 'GUEST', loginMethod: 'GOOGLE_ONLY', googleLinked: true, viewingCount: 2, canResetPassword: false });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|google-only-account|g-secret-sub|googleSub/);
  });

  it('ACC-02: an unknown account is 404 NOT_FOUND; a bad id is VALIDATION_FAILED', async () => {
    const auth = await bearer(1, 'BOSS');
    expect((await get('/999').set('Authorization', auth)).body.error.code).toBe('NOT_FOUND');
    const bad = await get('/abc').set('Authorization', auth);
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields).toHaveProperty('id');
  });

  it.each([
    ['limit=1000', 'limit'],
    ['role=ADMIN', 'role'],
    ['state=GONE', 'state'],
    ['sort=phone', 'sort'],
    [`q=${'x'.repeat(101)}`, 'q'],
    ['q=a%00b', 'q'],
    ['buildingId=abc', 'buildingId'],
    ['buildingId=0', 'buildingId'],
    ['buildingId=2147483648', 'buildingId'],
  ])('ACC-03: ?%s -> VALIDATION_FAILED on fields.%s, nothing read', async (query, field) => {
    const res = await get('?' + query).set('Authorization', await bearer(1, 'BOSS'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.fields).toHaveProperty(field);
    expect(db.user.findMany).not.toHaveBeenCalled();
  });

  it('ACC-01: a manager cannot PATCH an account (403)', async () => {
    const res = await patch({ isActive: false }, 'MANAGER');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('ACC-17: the manager endpoint accepts only a boolean and the displayed address', async () => {
    const path = '/api/v1/accounts/37/email-verification';
    const token = await bearer(2, 'MANAGER');
    const valid = { expectedEmail: 'tenant@example.com', emailVerified: true };
    for (const body of [{ ...valid, email: 'replacement@example.com' }, { ...valid, isActive: false },
      { ...valid, emailVerified: 'true' }, { emailVerified: true }]) {
      const res = await request(app.getHttpServer()).patch(path).set('Authorization', token).send(body);
      expect(res.status).toBe(400);
    }
    expect((await request(app.getHttpServer()).patch(path).set('Authorization', await bearer(3, 'TENANT')).send(valid)).status).toBe(403);
  });

  it.each([
    [{ phone: '0012345678' }, 'phone'],
    [{ phone: null }, 'phone'],
    [{ fullName: '   ' }, 'fullName'],
    [{ fullName: null }, 'fullName'],
    [{ email: 'not-an-email' }, 'email'],
    [{ isActive: 'false' }, 'isActive'],
    [{ isActive: null }, 'isActive'],
    [{ role: 'BOSS' }, 'role'],
    [{ passwordHash: 'x' }, 'passwordHash'],
  ])('ACC-04 / G-04 / ACC-08: PATCH %j -> VALIDATION_FAILED on fields.%s', async (body, field) => {
    const res = await patch(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.fields).toHaveProperty(field);
  });
});
