import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { fixtureSettingQuery } from '../../../test/fixtures/setting-query.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { PrismaModule } from '../../common/prisma/prisma.module.js';
import { getSetting } from '../../common/settings/get-setting.js';
import { TokenService } from '../auth/token.service.js';
import { SettingsModule } from './settings.module.js';

const globalBank = { bankBin: '970436', bankName: 'VCB', accountNo: '1111', accountName: 'GLOBAL' };
const localBank = { bankBin: '970422', bankName: 'MB', accountNo: '2222', accountName: 'BUILDING' };

describe('BLD-09 building setting routes', () => {
  let app: INestApplication;
  const local = new Map<string, any>();
  const global = new Map<string, any>([['bank_account', globalBank], ['default_contact', { phone: '0900000001' }]]);
  const audits: any[] = [];
  const users = new Map([[1, { id: 1, role: 'BOSS', isActive: true, mustChangePassword: false, passwordHash: 'boss' }],
    [2, { id: 2, role: 'MANAGER', isActive: true, mustChangePassword: false, passwordHash: 'manager' }]]);
  const key = (id: number, setting: string) => `${id}:${setting}`;
  const db: any = {
    user: { findUnique: vi.fn(async ({ where }: any) => users.get(where.id) ?? null) },
    building: { findUnique: vi.fn(async ({ where }: any) => where.id === 10 ? { id: 10 } : null),
      findMany: vi.fn(async () => [{ id: 10 }]) },
    setting: {
      findUnique: vi.fn(async ({ where }: any) => global.has(where.key) ? { value: global.get(where.key) } : null),
      findMany: vi.fn(async () => [...global].map(([k, value]) => ({ key: k, value }))),
    },
    buildingSetting: {
      findUnique: vi.fn(async ({ where }: any) => {
        const entry = key(where.buildingId_key.buildingId, where.buildingId_key.key);
        return local.has(entry) ? { value: local.get(entry) } : null;
      }),
      findMany: vi.fn(async ({ where }: any) => [...local].filter(([k]) => k.startsWith(`${where.buildingId}:`))
        .map(([k, value]) => ({ key: k.split(':')[1], value }))),
      upsert: vi.fn(async ({ create }: any) => { local.set(key(create.buildingId, create.key), create.value); }),
      delete: vi.fn(async ({ where }: any) => { local.delete(key(where.buildingId_key.buildingId, where.buildingId_key.key)); }),
    },
    auditLog: { create: vi.fn(async ({ data }: any) => { audits.push(data); }) },
    $queryRaw: vi.fn(async (sql: TemplateStringsArray, ...args: unknown[]) => await fixtureSettingQuery(db, sql, ...args) ?? []),
    $transaction: vi.fn(async (work: (tx: any) => unknown) => work(db)),
  };

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-building-settings-secret-0123456789');
    const module = await Test.createTestingModule({ imports: [PrismaModule, JwtModule.register({}), SettingsModule], providers: [TokenService,
      { provide: APP_GUARD, useClass: JwtAuthGuard }, { provide: APP_GUARD, useClass: MustChangePasswordGuard },
      { provide: APP_GUARD, useClass: RolesGuard }] }).overrideProvider(PrismaService).useValue(db).compile();
    app = module.createNestApplication(); configureApp(app); await app.init();
  });
  afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });
  beforeEach(() => { local.clear(); audits.length = 0; vi.clearAllMocks(); });
  async function api(method: string, path: string, actorId: 1 | 2, body?: unknown) {
    const token = await app.get(TokenService).signAccessToken(users.get(actorId) as any);
    return inProcessHttp(app, method, `/api/v1${path}`, body, { Authorization: `Bearer ${token}` });
  }

  it('BLD-09/AUD-01: Boss can override and revert, preserving global defaults and auditing changes', async () => {
    const original = await api('GET', '/buildings/10/settings', 1);
    expect(original.status).toBe(200);
    expect(original.body.data.bank_account).toEqual({ source: 'GLOBAL', value: globalBank });
    const updated = await api('PATCH', '/buildings/10/settings', 1, { key: 'bank_account', value: localBank });
    expect(updated.status).toBe(200);
    expect(updated.body.data.bank_account).toEqual({ source: 'BUILDING', value: localBank });
    expect(await getSetting(db, 'bank_account', 10)).toEqual(localBank);
    expect(await getSetting(db, 'bank_account', 11)).toEqual(globalBank);
    expect(await getSetting(db, 'contract_template', 10)).toBeUndefined();
    const restored = await api('DELETE', '/buildings/10/settings/bank_account', 1);
    expect(restored.status).toBe(200);
    expect(restored.body.data.bank_account).toEqual({ source: 'GLOBAL', value: globalBank });
    expect(audits.map(a => [a.entity, a.entityId, a.before.value, a.after.value])).toEqual([
      ['setting', 10, null, localBank], ['setting', 10, localBank, null],
    ]);
    for (const audit of audits) {
      expect(audit.before).toMatchObject({ buildingId: 10, key: 'bank_account' });
      expect(audit.after).toMatchObject({ buildingId: 10, key: 'bank_account' });
    }
    expect((await api('DELETE', '/buildings/10/settings/bank_account', 1)).status).toBe(200);
    expect(audits).toHaveLength(2);
  });

  it('BLD-09: manager, missing building, unknown key and malformed account are refused', async () => {
    expect((await api('PATCH', '/buildings/10/settings', 2, { key: 'bank_account', value: localBank })).status).toBe(403);
    expect((await api('GET', '/buildings/99/settings', 1)).status).toBe(404);
    expect((await api('PATCH', '/buildings/10/settings', 1, { key: 'email_templates', value: {} })).status).toBe(400);
    expect((await api('PATCH', '/buildings/10/settings', 1, { key: 'bank_account', value: { bankBin: 'x' } })).status).toBe(400);
    expect((await api('DELETE', '/buildings/10/settings/webhook', 1)).status).toBe(400);
    expect(local.size).toBe(0);
    expect(audits).toHaveLength(0);
  });
});
