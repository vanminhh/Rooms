import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { createFakePrisma, type FakePrisma, IDS, type Row } from '../../../test/fixtures/fake-prisma.js';
import { type Mail, MailerService } from '../mailer/mailer.service.js';
import { TokenService } from './token.service.js';

// AUTH-22, VIEW-18a, G-04 (D-51, owner 28/11/2026). Expected values come from docs/spec/10-auth.md AUTH-22,
// 13-viewings.md VIEW-18a, 00-overview.md G-04 / D-51, 20-reports-audit-settings.md AUD-01 and the GG-2 plan §5 rows.
// Outside edges replaced: PrismaService -> in-memory fake (the DB), MailerService -> spy (the mail provider).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SECRET = 'auth-delete-spec-secret-0123456789abcdef-0';
const GUEST_PHONE = '0900000006';
const GUEST_EMAIL = 'guest@example.com';
const GUEST_PASSWORD = 'Khach@2026';
const ANON_PHONE = '0000000006'; // '00' + id on 8 digits
const WRONG_PHONE = { error: { code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ', fields: { phone: 'Số điện thoại không đúng' } } };
const PAST = new Date('2026-11-01T03:00:00Z');
const FUTURE = new Date(Date.now() + 3 * 86_400_000);

let app: INestApplication;
let fake: FakePrisma;
let mailer: { send: Mock<(mail: Mail) => Promise<void>> };
let saved: string | undefined;

beforeEach(async () => {
  saved = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  fake = await createFakePrisma();
  mailer = { send: vi.fn<(mail: Mail) => Promise<void>>().mockResolvedValue(undefined) };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService).useValue(fake)
    .overrideProvider(MailerService).useValue(mailer)
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
  if (saved === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = saved;
});

const http = () => request(app.getHttpServer());
const tokenOf = (who: keyof typeof IDS.users) => app.get(TokenService).signAccessToken(fake.account(who) as never);
const del = (token: string, phone: unknown, lang?: string) => {
  const req = http().post('/api/v1/auth/me/delete').set('Authorization', 'Bearer ' + token);
  return (lang ? req.set('Accept-Language', lang) : req).send({ phone });
};
const snapshot = () => JSON.stringify({ users: fake.db.user, viewings: fake.db.viewing, sessions: fake.db.session, audit: fake.db.auditLog });
const viewing = (status: string, visitAt: Date, extra: Row = {}) => fake.viewing.create({ data: {
  roomId: 1, userId: IDS.users.guest, guestName: 'Đỗ Thị Khách', guestPhone: GUEST_PHONE, visitAt, status, ...extra,
} });

describe('AUTH-22: a guest deletes its own account', () => {
  it('AUTH-22: the row is locked and anonymised, the cookie is cleared, one audit row holds no personal data', async () => {
    Object.assign(fake.account('guest'), {
      googleSub: 'g-guest', googleEmail: 'guest.google@gmail.com', contactPhone: '0911111111',
      zaloUrl: 'https://zalo.me/0911111111', facebookUrl: 'https://facebook.com/khach',
    });
    const res = await del(await tokenOf('guest'), GUEST_PHONE);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: null });
    expect((res.headers['set-cookie'] as unknown as string[]).some(c => c.startsWith('rt=;'))).toBe(true);
    expect(fake.account('guest')).toMatchObject({
      role: 'GUEST', isActive: false, phone: ANON_PHONE, fullName: 'Tài khoản đã xóa', email: null, emailVerifiedAt: null,
      googleSub: null, googleEmail: null, contactPhone: null, zaloUrl: null, facebookUrl: null,
      passwordHash: '!deleted-account', mustChangePassword: false,
    });
    expect(fake.db.auditLog).toHaveLength(1);
    expect(fake.db.auditLog[0]).toMatchObject({ actorId: IDS.users.guest, action: 'user.delete_self', entity: 'user', entityId: IDS.users.guest });
    const logged = JSON.stringify(fake.db.auditLog[0]);
    for (const personal of [GUEST_PHONE, GUEST_EMAIL, 'Đỗ Thị Khách', 'guest.google@gmail.com', '0911111111']) expect(logged).not.toContain(personal);
  });

  it('VIEW-18a: NEW and CONFIRMED viewings (even past their start) are cancelled without a handler; DONE is unchanged; names and phones stay', async () => {
    const open = await viewing('NEW', FUTURE, { handledById: IDS.users.manager1 });
    const late = await viewing('CONFIRMED', PAST, { handledById: IDS.users.manager1, roomId: 2 });
    const done = await viewing('DONE', PAST, { handledById: IDS.users.manager1, roomId: 3 });
    expect((await del(await tokenOf('guest'), GUEST_PHONE)).status).toBe(200);
    const row = (id: unknown) => fake.db.viewing.find(v => v.id === id)!;
    for (const v of [open, late]) expect(row(v.id)).toMatchObject({ status: 'CANCELLED', handledById: null, userId: IDS.users.guest });
    expect(row(done.id)).toMatchObject({ status: 'DONE', handledById: IDS.users.manager1 });
    for (const v of [open, late, done]) expect(row(v.id)).toMatchObject({ guestName: 'Đỗ Thị Khách', guestPhone: GUEST_PHONE });
    expect(fake.db.auditLog[0].after).toEqual({ viewingsCancelled: 2 });
  });

  it('AUTH-22 / AUTH-T3: every session and unused reset link is revoked; the old access token is refused', async () => {
    const token = await tokenOf('guest');
    const later = new Date(Date.now() + 86_400_000);
    await fake.session.create({ data: { userId: IDS.users.guest, tokenHash: 's1', expiresAt: later } });
    await fake.session.create({ data: { userId: IDS.users.guest, tokenHash: 's2', expiresAt: later } });
    await fake.session.create({ data: { userId: IDS.users.tenant, tokenHash: 's3', expiresAt: later } });
    await fake.passwordResetToken.create({ data: { userId: IDS.users.guest, tokenHash: 'r1', expiresAt: later } });
    expect((await del(token, GUEST_PHONE)).status).toBe(200);
    for (const s of fake.db.session) expect(s.revokedAt instanceof Date).toBe(s.userId === IDS.users.guest);
    expect(fake.db.passwordResetToken[0].usedAt).toBeInstanceOf(Date);
    expect((await http().get('/api/v1/auth/me').set('Authorization', 'Bearer ' + token)).status).toBe(401);
  });

  it.each([
    ['a different phone', '0900000007'],
    ['the phone with spaces around it (the FE trims, AUTH-01)', ' 0900000006 '],
  ])('AUTH-22: %s -> VALIDATION_FAILED on fields.phone, nothing changes', async (_name, phone) => {
    const before = snapshot();
    const res = await del(await tokenOf('guest'), phone);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { phone: expect.any(String) } });
    expect(snapshot()).toBe(before);
  });

  it('AUTH-22: a wrong phone gets the "does not match" message, in English with Accept-Language: en (LOC-02)', async () => {
    const token = await tokenOf('guest');
    expect((await del(token, '0900000007')).body).toEqual(WRONG_PHONE);
    expect((await del(token, '0900000007', 'en')).body.error.fields).toEqual({ phone: 'The phone number does not match' });
  });

  it('AUTH-22: a TENANT gets FORBIDDEN and nothing changes', async () => {
    fake.account('tenant').mustChangePassword = false;
    const before = snapshot();
    const res = await del(await tokenOf('tenant'), '0900000004');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(snapshot()).toBe(before);
  });

  it('AUTH-22: a guest that somehow has a contract gets CONFLICT_STATE and nothing changes', async () => {
    await fake.contract.create({ data: { code: 'HD000099', buildingId: IDS.buildings.CG01, tenantId: IDS.users.guest } });
    await viewing('NEW', FUTURE);
    const before = snapshot();
    const res = await del(await tokenOf('guest'), GUEST_PHONE);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT_STATE');
    expect(snapshot()).toBe(before);
  });

  it('AUTH-22: without a login -> 401', async () => {
    expect((await http().post('/api/v1/auth/me/delete').send({ phone: GUEST_PHONE })).status).toBe(401);
  });

  it('AUTH-22: a second call is refused (the account is gone) and leaves a single audit row', async () => {
    const token = await tokenOf('guest');
    expect((await del(token, GUEST_PHONE)).status).toBe(200);
    expect((await del(token, GUEST_PHONE)).status).toBe(401);
    expect(fake.db.auditLog).toHaveLength(1);
  });
});

describe('AUTH-22: after the deletion', () => {
  beforeEach(async () => {
    expect((await del(await tokenOf('guest'), GUEST_PHONE)).status).toBe(200);
  });

  it('AUTH-22: the old phone and password no longer log in (INVALID_CREDENTIALS)', async () => {
    const res = await http().post('/api/v1/auth/login').send({ phone: GUEST_PHONE, password: GUEST_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('AUTH-22 / AUTH-11: the same phone and Gmail register a new account; the deleted row is not replaced', async () => {
    const res = await http().post('/api/v1/auth/register')
      .send({ fullName: 'Khách Trở Lại', phone: GUEST_PHONE, email: GUEST_EMAIL, password: 'MatKhau@2026' });
    expect(res.status).toBe(201);
    const fresh = fake.db.user.find(u => u.phone === GUEST_PHONE)!;
    expect(fresh.id).not.toBe(IDS.users.guest);
    expect(fresh).toMatchObject({ email: GUEST_EMAIL, role: 'GUEST' });
    expect(fake.account('guest')).toMatchObject({ phone: ANON_PHONE, isActive: false, fullName: 'Tài khoản đã xóa' });
  });

  it('AUTH-22 / AUTH-21: a login code for the anonymised phone sends nothing', async () => {
    expect((await http().post('/api/v1/auth/login-code').send({ phone: ANON_PHONE })).status).toBe(200);
    await new Promise(r => setTimeout(r, 60));
    expect(mailer.send).not.toHaveBeenCalled();
  });
});

describe('G-04 (D-51): the 00 range is kept for deleted accounts', () => {
  it('G-04: sign-up with a phone starting 00 -> VALIDATION_FAILED on fields.phone, no account', async () => {
    const res = await http().post('/api/v1/auth/register')
      .send({ fullName: 'Ai Đó', phone: '0012345678', email: 'ai.do@example.com', password: 'MatKhau@2026' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { phone: 'Số điện thoại không hợp lệ' } });
    expect(fake.db.user).toHaveLength(6);
  });
});

describe('A-33: deleting one\'s own account masks its earlier history', () => {
  it('A-33 / AUTH-22: the guest\'s old audit rows keep action and field names; phone, email and name become "(đã xóa)"', async () => {
    fake.auditLog.load([
      { id: 31n, actorId: 1, action: 'user.update', entity: 'user', entityId: IDS.users.guest, before: { phone: GUEST_PHONE, email: GUEST_EMAIL }, after: { phone: '0911111111', email: 'moi@example.com' }, createdAt: new Date('2026-11-01T00:00:00Z') },
      { id: 32n, actorId: IDS.users.guest, action: 'user.unlink_google', entity: 'user', entityId: IDS.users.guest, before: { googleEmail: 'khach@gmail.com' }, after: null, createdAt: new Date('2026-11-02T00:00:00Z') },
      { id: 33n, actorId: 1, action: 'user.update', entity: 'user', entityId: IDS.users.tenant, before: { phone: '0900000004' }, after: { phone: '0922222222' }, createdAt: new Date('2026-11-03T00:00:00Z') },
    ]);
    expect((await del(await tokenOf('guest'), GUEST_PHONE)).status).toBe(200);
    const row = (id: bigint) => fake.db.auditLog.find(a => a.id === id)!;
    expect(row(31n)).toMatchObject({ action: 'user.update', before: { phone: '(đã xóa)', email: '(đã xóa)' }, after: { phone: '(đã xóa)', email: '(đã xóa)' } });
    expect(row(32n)).toMatchObject({ action: 'user.unlink_google', before: { googleEmail: '(đã xóa)' }, after: null });
    expect(row(33n)).toMatchObject({ before: { phone: '0900000004' }, after: { phone: '0922222222' } }); // another account
  });
});
