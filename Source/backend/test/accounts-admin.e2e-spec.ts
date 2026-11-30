import { type INestApplication } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app.setup.js';
import { hashPassword } from '../src/common/crypto/password.js';
import { PrismaService } from '../src/common/prisma/prisma.service.js';
import { MailerService } from '../src/modules/mailer/mailer.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import { e2eName, newRunId, uniquePhone } from '../scripts/e2e/run.js';
import { rollbackPrismaFacade } from './fixtures/rollback-prisma.js';

// BE-AD-07, D-52, ACC-02..ACC-07, ACC-10, A-33 on the real dev PostgreSQL: case-insensitive and literal search, the real
// unique-constraint names, the row lock, JSON masking and BigInt audit ids. One rolled-back transaction per case, so no
// fixture row stays. Outside edge replaced: the mail provider. Expected values come from docs/spec/10-auth.md ACC-*.

const SECRET = 'test-only-accounts-admin-e2e-secret-0123456789';
const PASSWORD = 'MatKhau@2026';

async function withApp(work: (tx: Prisma.TransactionClient, app: INestApplication, boss: string) => Promise<void>) {
  vi.stubEnv('JWT_SECRET', SECRET);
  vi.stubEnv('CCCD_KEY', Buffer.alloc(32, 7).toString('base64'));
  const db = new PrismaService();
  const rollback = new Error('Expected fixture rollback');
  try {
    await db.$transaction(async tx => {
      const { AppModule } = await import('../src/app.module.js');
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService).useValue(rollbackPrismaFacade(tx))
        .overrideProvider(MailerService).useValue({ send: async () => undefined })
        .compile();
      const app = moduleRef.createNestApplication();
      configureApp(app);
      try {
        await app.init();
        const bossRow = await tx.user.findFirstOrThrow({ where: { role: 'BOSS', isActive: true } });
        await tx.user.update({ where: { id: bossRow.id }, data: { mustChangePassword: false } }); // rolled back
        const boss = 'Bearer ' + await moduleRef.get(TokenService).signAccessToken(bossRow);
        await work(tx, app, boss);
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

async function guestIn(tx: Prisma.TransactionClient, runId: string, label: string) {
  const phone = await uniquePhone(async p => !!await tx.user.findUnique({ where: { phone: p } }));
  return tx.user.create({ data: {
    role: 'GUEST', phone, fullName: e2eName(runId, label), email: `${label.toLowerCase().replace(/\W+/g, '-')}-${runId.toLowerCase()}@example.com`,
    emailVerifiedAt: new Date(), passwordHash: await hashPassword(PASSWORD), mustChangePassword: false,
  } });
}

it('BE-AD-07 ACC-03, ACC-04, ACC-05: search is case-insensitive and literal; taken phone/email map to their codes; lock blocks login', async () => {
  const runId = newRunId();
  await withApp(async (tx, app, boss) => {
    const http = () => request(app.getHttpServer());
    const a = await guestIn(tx, runId, 'Ngọc 50%_x');
    const b = await guestIn(tx, runId, 'Other');
    const search = async (q: string) => (await http().get('/api/v1/accounts').query({ q, limit: 100 }).set('Authorization', boss).expect(200)).body;
    const lower = await search(`${runId.toLowerCase()}] ngọc`); // the name is '[E2E <runId>] Ngọc 50%_x'
    expect(lower.data.map((r: { id: number }) => r.id)).toContain(a.id);
    const literal = await search(`50%_x`);
    expect(literal.data.map((r: { id: number }) => r.id)).toEqual(expect.arrayContaining([a.id]));
    expect(literal.data.every((r: { fullName: string }) => r.fullName.includes('50%_x'))).toBe(true);

    const taken = await http().patch(`/api/v1/accounts/${b.id}`).set('Authorization', boss).send({ phone: a.phone });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('PHONE_TAKEN');
    const takenEmail = await http().patch(`/api/v1/accounts/${b.id}`).set('Authorization', boss).send({ email: a.email });
    expect(takenEmail.body.error.code).toBe('EMAIL_TAKEN');

    const renamed = await http().patch(`/api/v1/accounts/${b.id}`).set('Authorization', boss).send({ fullName: e2eName(runId, 'Renamed') }).expect(200);
    expect(renamed.body.data.fullName).toBe(e2eName(runId, 'Renamed'));
    const audit = await tx.auditLog.findFirstOrThrow({ where: { action: 'user.update', entityId: b.id } });
    expect(audit.after).toEqual({ fullName: e2eName(runId, 'Renamed') });

    await http().patch(`/api/v1/accounts/${a.id}`).set('Authorization', boss).send({ isActive: false }).expect(200);
    const locked = await http().post('/api/v1/auth/login').send({ phone: a.phone, password: PASSWORD });
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    await http().patch(`/api/v1/accounts/${a.id}`).set('Authorization', boss).send({ isActive: true }).expect(200);
    await http().post('/api/v1/auth/login').send({ phone: a.phone, password: PASSWORD }).expect(200);
  });
}, 180000);

it('BE-AD-07 ACC-06, ACC-07, ACC-10, A-33: reset password, delete with masked history, then delete history rows', async () => {
  const runId = newRunId();
  await withApp(async (tx, app, boss) => {
    const http = () => request(app.getHttpServer());
    const g = await guestIn(tx, runId, 'Deleted by Boss');
    const reset = await http().post(`/api/v1/accounts/${g.id}/reset-password`).set('Authorization', boss).send({}).expect(200);
    const login = await http().post('/api/v1/auth/login').send({ phone: g.phone, password: reset.body.data.temporaryPassword }).expect(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);

    await http().patch(`/api/v1/accounts/${g.id}`).set('Authorization', boss).send({ fullName: e2eName(runId, 'Before delete') }).expect(200);
    await http().post(`/api/v1/accounts/${g.id}/delete`).set('Authorization', boss).send({}).expect(200);
    const row = await tx.user.findUniqueOrThrow({ where: { id: g.id } });
    expect(row).toMatchObject({ isActive: false, phone: '00' + String(g.id).padStart(8, '0'), fullName: 'Tài khoản đã xóa', email: null });
    const history = await tx.auditLog.findMany({ where: { entity: 'user', entityId: g.id }, orderBy: { id: 'asc' } });
    const text = JSON.stringify(history, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(text).not.toContain(g.phone);
    expect(text).not.toContain(g.email!);
    expect(text).not.toContain('Before delete');
    expect(history.find(h => h.action === 'user.update')!.after).toEqual({ fullName: '(đã xóa)' });

    // Deleted accounts: only under their own filter (ACC-03).
    const hidden = await http().get('/api/v1/accounts').query({ q: '00' + String(g.id).padStart(8, '0') }).set('Authorization', boss).expect(200);
    expect(hidden.body.data).toEqual([]);
    const shown = await http().get('/api/v1/accounts').query({ q: '00' + String(g.id).padStart(8, '0'), state: 'DELETED' }).set('Authorization', boss).expect(200);
    expect(shown.body.data.map((r: { id: number }) => r.id)).toEqual([g.id]);

    // ACC-10 with real BigInt ids read through AUD-04.
    const logs = await http().get('/api/v1/audit-logs').query({ entity: 'user', entityId: g.id, limit: 100 }).set('Authorization', boss).expect(200);
    const first = logs.body.data[0].id as string;
    await http().delete(`/api/v1/accounts/${g.id}/history/${first}`).set('Authorization', boss).expect(200);
    expect(await tx.auditLog.count({ where: { id: BigInt(first) } })).toBe(0);
    const cleared = await http().delete(`/api/v1/accounts/${g.id}/history`).set('Authorization', boss).expect(200);
    expect(cleared.body.data.count).toBe(history.length - 1);
    expect(await tx.auditLog.count({ where: { entity: 'user', entityId: g.id } })).toBe(0);
  });
}, 180000);
