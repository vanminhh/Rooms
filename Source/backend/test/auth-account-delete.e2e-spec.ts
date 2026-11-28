import { type INestApplication } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app.setup.js';
import { hashPassword } from '../src/common/crypto/password.js';
import { PrismaService } from '../src/common/prisma/prisma.service.js';
import { MailerService } from '../src/modules/mailer/mailer.service.js';
import { e2eName, newRunId, uniquePhone } from '../scripts/e2e/run.js';
import { rollbackPrismaFacade } from './fixtures/rollback-prisma.js';

// BE-GG-16, AUTH-22, VIEW-18a, G-04 (D-51) on the real dev PostgreSQL: the row lock, the users/viewings CHECKs and the
// open-viewing unique index see the anonymised row. One rolled-back transaction, so no fixture row stays.
// Outside edge replaced: the mail provider. Expected values come from docs/spec/10-auth.md AUTH-22 and 13-viewings.md.

const SECRET = 'test-only-account-delete-e2e-secret-0123456789';
const PASSWORD = 'MatKhau@2026';

async function withApp(work: (tx: Prisma.TransactionClient, app: INestApplication) => Promise<void>) {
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

it('BE-GG-16 AUTH-22, VIEW-18a: a guest deletes its account; open viewings close, past ones keep name and phone; the phone and email sign up again', async () => {
  const runId = newRunId();
  const email = `del-${runId.toLowerCase()}@example.com`;
  const name = e2eName(runId, 'Deleted guest');
  await withApp(async (tx, app) => {
    const http = () => request(app.getHttpServer());
    const phone = await uniquePhone(async p => !!await tx.user.findUnique({ where: { phone: p } }));
    const guest = await tx.user.create({ data: {
      role: 'GUEST', phone, fullName: name, email, emailVerifiedAt: new Date(), passwordHash: await hashPassword(PASSWORD),
      mustChangePassword: false, googleSub: 'e2e-del-' + runId, googleEmail: email,
    } });
    const rooms = await tx.room.findMany({ take: 2, orderBy: { id: 'asc' }, select: { id: true } });
    expect(rooms).toHaveLength(2);
    const base = { userId: guest.id, guestName: name, guestPhone: phone };
    const open = await tx.viewing.create({ data: { ...base, roomId: rooms[0].id, visitAt: new Date(Date.now() + 2 * 86_400_000), status: 'NEW' } });
    const done = await tx.viewing.create({ data: { ...base, roomId: rooms[1].id, visitAt: new Date(Date.now() - 2 * 86_400_000), status: 'DONE' } });

    const login = await http().post('/api/v1/auth/login').send({ phone, password: PASSWORD }).expect(200);
    const token = login.body.data.accessToken as string;
    await http().post('/api/v1/auth/me/delete').set('Authorization', 'Bearer ' + token).send({ phone: phone.slice(0, -1) + (phone.endsWith('9') ? '0' : '9') }).expect(400);
    await http().post('/api/v1/auth/me/delete').set('Authorization', 'Bearer ' + token).send({ phone }).expect(200);

    const row = await tx.user.findUniqueOrThrow({ where: { id: guest.id } });
    expect(row).toMatchObject({
      isActive: false, phone: '00' + String(guest.id).padStart(8, '0'), fullName: 'Tài khoản đã xóa', email: null,
      emailVerifiedAt: null, googleSub: null, googleEmail: null, passwordHash: '!deleted-account', role: 'GUEST',
    });
    expect(await tx.viewing.findUniqueOrThrow({ where: { id: open.id } })).toMatchObject({ status: 'CANCELLED', handledById: null, guestName: name, guestPhone: phone });
    expect(await tx.viewing.findUniqueOrThrow({ where: { id: done.id } })).toMatchObject({ status: 'DONE', guestName: name, guestPhone: phone });
    expect(await tx.session.count({ where: { userId: guest.id, revokedAt: null } })).toBe(0);
    const audit = await tx.auditLog.findMany({ where: { action: 'user.delete_self', entityId: guest.id } });
    expect(audit).toHaveLength(1);
    const logged = JSON.stringify({ before: audit[0].before, after: audit[0].after, ip: audit[0].ip }); // id is a BigInt
    expect(audit[0].after).toEqual({ viewingsCancelled: 1 });
    for (const personal of [phone, email, name]) expect(logged).not.toContain(personal);

    await http().get('/api/v1/auth/me').set('Authorization', 'Bearer ' + token).expect(401);
    await http().post('/api/v1/auth/login').send({ phone, password: PASSWORD }).expect(401);
    await http().post('/api/v1/auth/register').send({ fullName: name, phone, email, password: PASSWORD }).expect(201);
    const fresh = await tx.user.findUniqueOrThrow({ where: { phone } });
    expect(fresh.id).not.toBe(guest.id);
    expect(fresh.email).toBe(email);
  });
}, 180000);

it('BE-GG-16 G-04: sign-up with a phone starting 00 is refused before any row is written', async () => {
  await withApp(async (tx, app) => {
    const before = await tx.user.count();
    const res = await request(app.getHttpServer()).post('/api/v1/auth/register')
      .send({ fullName: 'G-04', phone: '0012345678', email: `g04-${newRunId().toLowerCase()}@example.com`, password: PASSWORD }).expect(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { phone: 'Số điện thoại không hợp lệ' } });
    expect(await tx.user.count()).toBe(before);
  });
}, 120000);
