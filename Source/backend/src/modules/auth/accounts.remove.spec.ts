import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { verifyPassword } from '../../common/crypto/password.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { createFakePrisma, type FakePrisma, IDS, type Row } from '../../../test/fixtures/fake-prisma.js';
import { MailerService } from '../mailer/mailer.service.js';
import { TokenService } from './token.service.js';

// D-52, ACC-06, ACC-07, ACC-10, A-33 (owner 30/11/2026). Expected values come from docs/spec/10-auth.md ACC-06/07/10,
// AUTH-22, AUTH-05, AUTH-T3, 00-overview A-23/A-33/D-51 and 20-reports AUD-01, not from the code under test.
// Outside edges replaced: PrismaService -> in-memory fake (the DB), MailerService -> spy.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SECRET = 'accounts-remove-spec-secret-0123456789abcdef';
let app: INestApplication;
let fake: FakePrisma;
let saved: string | undefined;

beforeEach(async () => {
  saved = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  fake = await createFakePrisma();
  fake.account('boss').mustChangePassword = false;
  fake.account('manager1').mustChangePassword = false;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService).useValue(fake)
    .overrideProvider(MailerService).useValue({ send: vi.fn().mockResolvedValue(undefined) })
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
  if (saved === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = saved;
});

const tokenOf = (who: keyof typeof IDS.users) => app.get(TokenService).signAccessToken(fake.account(who) as never);
const call = async (method: 'post' | 'delete', path: string, who: keyof typeof IDS.users = 'boss', body: object = {}) =>
  request(app.getHttpServer())[method]('/api/v1/accounts' + path).set('Authorization', 'Bearer ' + await tokenOf(who)).send(body);
const snapshot = () => JSON.stringify({ users: fake.db.user, viewings: fake.db.viewing, sessions: fake.db.session, audit: fake.db.auditLog },
  (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
const GUEST = IDS.users.guest;
const later = () => new Date(Date.now() + 86_400_000);

describe('ACC-06: the Boss deletes an account', () => {
  it('ACC-06 / AUTH-22: a guest is locked and anonymised, its open viewings cancelled, sessions and links ended', async () => {
    const open = await fake.viewing.create({ data: { roomId: 1, userId: GUEST, guestName: 'Đỗ Thị Khách', guestPhone: '0900000006', status: 'NEW', handledById: IDS.users.manager1 } });
    const done = await fake.viewing.create({ data: { roomId: 2, userId: GUEST, guestName: 'Đỗ Thị Khách', guestPhone: '0900000006', status: 'DONE' } });
    await fake.session.create({ data: { userId: GUEST, tokenHash: 's1', expiresAt: later() } });
    await fake.passwordResetToken.create({ data: { userId: GUEST, tokenHash: 'r1', expiresAt: later() } });
    const res = await call('post', `/${GUEST}/delete`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: null });
    expect(fake.account('guest')).toMatchObject({
      isActive: false, phone: '0000000006', fullName: 'Tài khoản đã xóa', email: null, emailVerifiedAt: null,
      googleSub: null, googleEmail: null, passwordHash: '!deleted-account',
    });
    expect(fake.db.viewing.find(v => v.id === open.id)).toMatchObject({ status: 'CANCELLED', handledById: null });
    expect(fake.db.viewing.find(v => v.id === done.id)).toMatchObject({ status: 'DONE', guestPhone: '0900000006' });
    expect(fake.db.session[0].revokedAt).toBeInstanceOf(Date);
    expect(fake.db.passwordResetToken[0].usedAt).toBeInstanceOf(Date);
    const log = fake.db.auditLog.find(a => a.action === 'user.delete_by_boss')!;
    expect(log).toMatchObject({ actorId: IDS.users.boss, entity: 'user', entityId: GUEST, after: { role: 'GUEST', viewingsCancelled: 1 } });
    expect(JSON.stringify(log)).not.toMatch(/0900000006|guest@example\.com|Đỗ Thị Khách/);
  });

  it('A-33: the account\'s earlier history keeps action, time and field names but its personal values become "(đã xóa)"', async () => {
    fake.auditLog.load([
      { id: 11n, actorId: 1, action: 'user.update', entity: 'user', entityId: GUEST, before: { phone: '0900000006', fullName: 'Đỗ Thị Khách' }, after: { phone: '0911111111', fullName: 'Khách Mới' }, createdAt: new Date('2026-11-01T00:00:00Z') },
      { id: 12n, actorId: 1, action: 'user.lock', entity: 'user', entityId: GUEST, before: { isActive: true }, after: { isActive: false }, createdAt: new Date('2026-11-02T00:00:00Z') },
      { id: 13n, actorId: 1, action: 'user.update', entity: 'user', entityId: IDS.users.tenant, before: { phone: '0900000004' }, after: { phone: '0922222222' }, createdAt: new Date('2026-11-03T00:00:00Z') },
    ]);
    expect((await call('post', `/${GUEST}/delete`)).status).toBe(200);
    const row = (id: bigint) => fake.db.auditLog.find(a => a.id === id)!;
    expect(row(11n)).toMatchObject({ action: 'user.update', before: { phone: '(đã xóa)', fullName: '(đã xóa)' }, after: { phone: '(đã xóa)', fullName: '(đã xóa)' } });
    expect(row(12n)).toMatchObject({ before: { isActive: true }, after: { isActive: false } });
    expect(row(13n)).toMatchObject({ before: { phone: '0900000004' }, after: { phone: '0922222222' } }); // another account
  });

  it('ACC-15 / A-33: deleting clears gender and date of birth and masks them in the earlier history', async () => {
    Object.assign(fake.account('guest'), { gender: 'FEMALE', dateOfBirth: new Date('1990-05-20T00:00:00Z') });
    fake.auditLog.load([
      { id: 21n, actorId: 1, action: 'user.update', entity: 'user', entityId: GUEST, before: { gender: null, dateOfBirth: null }, after: { gender: 'FEMALE', dateOfBirth: '1990-05-20' }, createdAt: new Date('2026-12-01T00:00:00Z') },
    ]);
    expect((await call('post', `/${GUEST}/delete`)).status).toBe(200);
    expect(fake.account('guest')).toMatchObject({ gender: null, dateOfBirth: null });
    expect(fake.db.auditLog.find(a => a.id === 21n)).toMatchObject({ before: { gender: null, dateOfBirth: null }, after: { gender: '(đã xóa)', dateOfBirth: '(đã xóa)' } });
  });

  it.each([
    ['a tenant with a contract', 'tenant', 409, 'CONFLICT_STATE'],
    ['a manager assigned to a building', 'manager1', 409, 'CONFLICT_STATE'],
    ['the Boss account', 'boss', 403, 'FORBIDDEN'],
  ] as const)('ACC-06: %s is refused and nothing changes', async (_name, who, status, code) => {
    const before = snapshot();
    const res = await call('post', `/${IDS.users[who]}/delete`);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(snapshot()).toBe(before);
  });

  it('ACC-06: an account already deleted -> CONFLICT_STATE; an unknown id -> NOT_FOUND; a manager calling -> FORBIDDEN', async () => {
    expect((await call('post', `/${GUEST}/delete`)).status).toBe(200);
    expect((await call('post', `/${GUEST}/delete`)).body.error.code).toBe('CONFLICT_STATE');
    expect((await call('post', '/999/delete')).body.error.code).toBe('NOT_FOUND');
    expect((await call('post', `/${IDS.users.tenant}/delete`, 'manager1')).body.error.code).toBe('FORBIDDEN');
  });

  it('ACC-06 / AUTH-11: the deleted guest\'s phone and email sign up again as a new account', async () => {
    expect((await call('post', `/${GUEST}/delete`)).status).toBe(200);
    const res = await request(app.getHttpServer()).post('/api/v1/auth/register')
      .send({ fullName: 'Khách Trở Lại', phone: '0900000006', email: 'guest@example.com', password: 'MatKhau@2026' });
    expect(res.status).toBe(201);
    expect(fake.db.user.find(u => u.phone === '0900000006')!.id).not.toBe(GUEST);
  });
});

describe('ACC-07: the Boss resets a password', () => {
  it('ACC-07 / AUTH-05 / AUTH-T3: a temporary password shown once, a change forced, every session ended, audit kept', async () => {
    await fake.session.create({ data: { userId: GUEST, tokenHash: 's1', expiresAt: later() } });
    const res = await call('post', `/${GUEST}/reset-password`);
    expect(res.status).toBe(200);
    const { temporaryPassword } = res.body.data;
    expect(typeof temporaryPassword).toBe('string');
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(await verifyPassword(fake.account('guest').passwordHash as string, temporaryPassword)).toBe(true);
    expect(fake.account('guest')).toMatchObject({ mustChangePassword: true, isActive: true });
    expect(fake.db.session[0].revokedAt).toBeInstanceOf(Date);
    const log = fake.db.auditLog.find(a => a.action === 'user.reset_password_by_staff')!;
    expect(log).toMatchObject({ actorId: IDS.users.boss, entityId: GUEST });
    expect(JSON.stringify(log)).not.toContain(temporaryPassword);
    // The new password logs in and must be changed (AUTH-05).
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ phone: '0900000006', password: temporaryPassword });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
  });

  it('ACC-07: a Boss can set an exact temporary password, ending sessions and unused email reset links', async () => {
    const temporaryPassword = ' Tam-7bQ9 ';
    await fake.session.create({ data: { userId: GUEST, tokenHash: 's1', expiresAt: later() } });
    await fake.passwordResetToken.create({ data: { userId: GUEST, tokenHash: 'r1', expiresAt: later() } });
    const reset = await call('post', `/${GUEST}/reset-password`, 'boss', { temporaryPassword });

    expect(reset.status).toBe(200);
    expect(reset.headers['cache-control']).toBe('no-store');
    expect(reset.body).toEqual({ data: { temporaryPassword } });
    const guest = fake.account('guest');
    expect(guest).toMatchObject({ mustChangePassword: true, isActive: true });
    expect(fake.db.session[0].revokedAt).toBeInstanceOf(Date);
    expect(fake.db.passwordResetToken[0].usedAt).toBeInstanceOf(Date);
    const log = fake.db.auditLog.find(a => a.action === 'user.reset_password_by_staff')!;
    expect(log).toMatchObject({ actorId: IDS.users.boss, entityId: GUEST, after: { via: 'accounts' } });
    expect(JSON.stringify([log.before, log.after])).not.toContain(temporaryPassword);
    expect(JSON.stringify([log.before, log.after])).not.toContain(guest.passwordHash);

    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ phone: guest.phone, password: temporaryPassword });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
  });

  it('ACC-07: rejects invalid manual passwords and a non-Boss actor without changing the account', async () => {
    const before = snapshot();
    for (const temporaryPassword of ['', '1234567', null, 12345678]) {
      const res = await call('post', `/${GUEST}/reset-password`, 'boss', { temporaryPassword });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_FAILED', fields: { temporaryPassword: 'Mật khẩu tối thiểu 8 ký tự' },
      });
    }
    const forbidden = await call('post', `/${GUEST}/reset-password`, 'manager1', { temporaryPassword: 'Tam-7bQ9' });
    expect(forbidden.status).toBe(403);
    expect(snapshot()).toBe(before);
  });

  it.each([
    ['an account made through Google (D-51)', { passwordHash: '!google-only-account' }, 409, 'CONFLICT_STATE'],
    ['a tenant waiting for its first contract (A-23)', { role: 'TENANT', passwordHash: '!pending-contract-tenant' }, 409, 'CONFLICT_STATE'],
    ['a deleted account', { passwordHash: '!deleted-account', isActive: false }, 409, 'CONFLICT_STATE'],
    ['the Boss account', { role: 'BOSS' }, 403, 'FORBIDDEN'],
  ] as const)('ACC-07: %s is refused and keeps its password', async (_name, extra, status, code) => {
    // A second BOSS row would break the "only one Boss" rule in the real DB; the fake only checks this service's guard.
    Object.assign(fake.account('guest'), extra as Row);
    const hash = fake.account('guest').passwordHash;
    const res = await call('post', `/${GUEST}/reset-password`, 'boss', { temporaryPassword: 'Tam-7bQ9' });
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(fake.account('guest').passwordHash).toBe(hash);
  });
});

describe('ACC-10: the Boss deletes history', () => {
  beforeEach(() => {
    fake.auditLog.load([
      { id: 21n, actorId: 1, action: 'user.update', entity: 'user', entityId: GUEST, before: { fullName: 'A' }, after: { fullName: 'B' }, createdAt: new Date() },
      { id: 22n, actorId: 1, action: 'user.lock', entity: 'user', entityId: GUEST, before: { isActive: true }, after: { isActive: false }, createdAt: new Date() },
      { id: 23n, actorId: 1, action: 'user.update', entity: 'user', entityId: IDS.users.tenant, before: {}, after: {}, createdAt: new Date() },
      { id: 24n, actorId: 1, action: 'invoice.issue', entity: 'invoice', entityId: GUEST, before: null, after: null, createdAt: new Date() },
    ]);
  });
  const ids = () => fake.db.auditLog.map(a => String(a.id));

  it('ACC-10: one entry is deleted for good and nothing new is logged', async () => {
    const res = await call('delete', `/${GUEST}/history/21`);
    expect(res.status).toBe(200);
    expect(ids()).toEqual(['22', '23', '24']);
  });

  it('ACC-10: a row of another account, another entity or no row at all -> NOT_FOUND, nothing deleted', async () => {
    for (const logId of ['23', '24', '999']) {
      const res = await call('delete', `/${GUEST}/history/${logId}`);
      expect(res.status).toBe(404);
    }
    expect(ids()).toEqual(['21', '22', '23', '24']);
  });

  it('ACC-10: "Xóa toàn bộ lịch sử" removes only that account\'s user rows and answers the count', async () => {
    const res = await call('delete', `/${GUEST}/history`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ count: 2 });
    expect(ids()).toEqual(['23', '24']);
  });

  it('ACC-10: a bad log id is VALIDATION_FAILED; an unknown account NOT_FOUND; a manager FORBIDDEN', async () => {
    const bad = await call('delete', `/${GUEST}/history/abc`);
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields).toHaveProperty('logId');
    expect((await call('delete', '/999/history')).status).toBe(404);
    expect((await call('delete', `/${GUEST}/history`, 'manager1')).status).toBe(403);
    expect(ids()).toEqual(['21', '22', '23', '24']);
  });
});
