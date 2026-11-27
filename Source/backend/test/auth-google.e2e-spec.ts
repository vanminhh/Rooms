import { type INestApplication, UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app.setup.js';
import { hashPassword } from '../src/common/crypto/password.js';
import { ErrorCode } from '../src/common/errors/error-code.js';
import { PrismaService } from '../src/common/prisma/prisma.service.js';
import { GoogleService, type GoogleIdentity } from '../src/modules/auth/google.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import { e2eName, newRunId, uniquePhone } from '../scripts/e2e/run.js';
import { rollbackPrismaFacade } from './fixtures/rollback-prisma.js';

// BE-GG-08, D-50, AUTH-17..AUTH-20 on the real dev PostgreSQL (migration 20261127000000_google_login applied).
// Outside edge replaced: Google (GoogleService answers from a table). Everything runs in one rolled-back transaction
// per case, so no fixture row stays. Expected values come from docs/spec/10-auth.md, not from the code.

const SECRET = 'test-only-google-login-e2e-secret-0123456789';

async function withApp(google: Record<string, GoogleIdentity>, work: (tx: Prisma.TransactionClient, app: INestApplication) => Promise<void>) {
  vi.stubEnv('JWT_SECRET', SECRET);
  vi.stubEnv('CCCD_KEY', Buffer.alloc(32, 7).toString('base64'));
  const db = new PrismaService();
  const rollback = new Error('Expected fixture rollback');
  try {
    await db.$transaction(async tx => {
      const { AppModule } = await import('../src/app.module.js');
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService).useValue(rollbackPrismaFacade(tx))
        .overrideProvider(GoogleService).useValue({
          verify: async (token: string) => {
            if (!google[token]) throw new UnauthorizedException(ErrorCode.GOOGLE_TOKEN_INVALID);
            return google[token];
          },
        })
        .compile();
      const app = moduleRef.createNestApplication();
      configureApp(app);
      try {
        await app.init();
        await work(tx, app);
        throw rollback;
      } finally { await app.close(); }
    }, { timeout: 120000, maxWait: 10000 });
  } catch (error) {
    if (error !== rollback) throw error;
  } finally {
    await db.$disconnect();
    vi.unstubAllEnvs();
  }
}

const phoneIn = (tx: Prisma.TransactionClient) => uniquePhone(async p => !!await tx.user.findUnique({ where: { phone: p } }));

it('BE-GG-08 AUTH-17, AUTH-18: Google sign-up stores the link and the next Google login goes straight in', async () => {
  const runId = newRunId();
  const email = `gg-${runId.toLowerCase()}@example.com`;
  const google = { newcomer: { sub: 'e2e-' + runId, email, name: e2eName(runId, 'Google guest') } };
  await withApp(google, async (tx, app) => {
    const http = () => request(app.getHttpServer());
    const first = await http().post('/api/v1/auth/google').send({ idToken: 'newcomer' }).expect(200);
    expect(first.body.data).toMatchObject({ status: 'NEEDS_PROFILE', email });
    expect(await tx.user.count({ where: { email } })).toBe(0);
    const phone = await phoneIn(tx);
    const done = await http().post('/api/v1/auth/google/complete')
      .send({ signupToken: first.body.data.signupToken, phone, fullName: google.newcomer.name }).expect(200);
    expect(done.body.data.user).toMatchObject({ role: 'GUEST', phone, email, emailVerified: true, googleLinked: true, googleEmail: email });
    const row = await tx.user.findUniqueOrThrow({ where: { phone } });
    expect(row).toMatchObject({ googleSub: google.newcomer.sub, googleEmail: email, passwordHash: '!google-only-account' });
    const me = await http().get('/api/v1/auth/me').set('Authorization', 'Bearer ' + done.body.data.accessToken).expect(200);
    expect(me.body.data).toMatchObject({ id: row.id, googleLinked: true });
    const again = await http().post('/api/v1/auth/google').send({ idToken: 'newcomer' }).expect(200);
    expect(again.body.data).toMatchObject({ status: 'LOGGED_IN', user: { id: row.id } });
    await http().post('/api/v1/auth/login').send({ phone, password: 'any-password-1' }).expect(401);
  });
}, 180000);

it('BE-GG-08 AUTH-17, AUTH-20: a tenant links Google and logs in at the tenant entry; staff are refused', async () => {
  const runId = newRunId();
  const google = {
    tenant: { sub: 'e2e-t-' + runId, email: `gt-${runId.toLowerCase()}@example.com`, name: null },
    manager: { sub: 'e2e-m-' + runId, email: `gm-${runId.toLowerCase()}@example.com`, name: null },
  };
  await withApp(google, async (tx, app) => {
    const http = () => request(app.getHttpServer());
    const passwordHash = await hashPassword('Fixture@2026');
    const make = async (role: 'TENANT' | 'MANAGER') => tx.user.create({ data: { role, phone: await phoneIn(tx),
      fullName: e2eName(runId, role), passwordHash, mustChangePassword: false, email: `acc-${role.toLowerCase()}-${runId.toLowerCase()}@example.com` } });
    const tenant = await make('TENANT');
    const manager = await make('MANAGER');
    const tokens = app.get(TokenService);
    const linked = await http().post('/api/v1/auth/me/google/link').set('Authorization', 'Bearer ' + await tokens.signAccessToken(tenant))
      .send({ idToken: 'tenant' }).expect(200);
    expect(linked.body.data).toMatchObject({ googleLinked: true, googleEmail: google.tenant.email, email: tenant.email });
    expect(await tx.auditLog.count({ where: { action: 'user.link_google', entityId: tenant.id } })).toBe(1);
    const login = await http().post('/api/v1/auth/google').send({ idToken: 'tenant', portal: 'TENANT' }).expect(200);
    expect(login.body.data).toMatchObject({ status: 'LOGGED_IN', user: { id: tenant.id, role: 'TENANT' } });
    const staff = await http().post('/api/v1/auth/google').send({ idToken: 'tenant', portal: 'STAFF' }).expect(403);
    expect(staff.body.error.code).toBe('GOOGLE_NOT_ALLOWED');
    const refused = await http().post('/api/v1/auth/me/google/link').set('Authorization', 'Bearer ' + await tokens.signAccessToken(manager))
      .send({ idToken: 'manager' }).expect(403);
    expect(refused.body.error.code).toBe('FORBIDDEN');
    expect((await tx.user.findUniqueOrThrow({ where: { id: manager.id } })).googleSub).toBeNull();
    const unlinked = await http().post('/api/v1/auth/me/google/unlink').set('Authorization', 'Bearer ' + await tokens.signAccessToken(tenant))
      .send({}).expect(200);
    expect(unlinked.body.data).toMatchObject({ googleLinked: false, googleEmail: null });
  });
}, 180000);
