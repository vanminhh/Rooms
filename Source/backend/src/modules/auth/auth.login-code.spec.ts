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

// D-51, AUTH-21, AUTH-07, AUTH-20 (owner 28/11/2026). Expected values come from docs/spec/10-auth.md (AUTH-13 code rules,
// AUTH-21, AUTH-07), 00-overview D-51 / A-31 and 01-architecture#error-codes, not from the code under test.
// Outside edges replaced: PrismaService -> in-memory fake (the DB), MailerService -> spy (the mail provider).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SECRET = 'auth-login-code-spec-secret-0123456789abcdef';
const GOOGLE_ONLY = '!google-only-account';
const PHONE = '0912345678';
const EMAIL = 'khach.google@gmail.com';
const OTP_INVALID = { error: { code: 'OTP_INVALID', message: 'Mã xác minh không đúng hoặc đã hết hạn' } };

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
  vi.useRealTimers();
  await app.close();
  if (saved === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = saved;
});

const http = () => request(app.getHttpServer());
const googleAccount = (extra: Row = {}) => fake.user.create({ data: {
  role: 'GUEST', phone: PHONE, fullName: 'Khách Google', email: EMAIL, emailVerifiedAt: new Date('2026-11-27T00:00:00Z'),
  passwordHash: GOOGLE_ONLY, googleSub: 'g-1', googleEmail: EMAIL, mustChangePassword: false, isActive: true, ...extra,
} });
const askCode = (phone = PHONE, portal?: string) => http().post('/api/v1/auth/login-code').send({ phone, ...(portal ? { portal } : {}) });
const verify = (code: string, extra: object = {}, lang?: string) => {
  const req = http().post('/api/v1/auth/login-code/verify');
  return (lang ? req.set('Accept-Language', lang) : req).send({ phone: PHONE, code, ...extra });
};
const settle = () => new Promise(r => setTimeout(r, 60)); // the send runs after the reply
async function mailedCode(): Promise<string> {
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalled());
  return mailer.send.mock.calls.at(-1)![0].text.match(/\d{6}/)![0];
}
const otherCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

describe('AUTH-21: who gets a code', () => {
  it('AUTH-21: an account made through Google gets the code at its Gmail; the reply is 200 with no body', async () => {
    await googleAccount();
    const res = await askCode();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: null });
    await mailedCode();
    expect(mailer.send.mock.calls[0][0].to).toBe(EMAIL);
    expect(fake.db.emailOtp).toHaveLength(1);
  });

  it('AUTH-21: an unknown phone gets the same reply and nothing is mailed or stored', async () => {
    const res = await askCode('0987654321');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: null });
    await settle();
    expect(mailer.send).not.toHaveBeenCalled();
    expect(fake.db.emailOtp).toHaveLength(0);
  });

  it.each([
    ['an account with a password', { passwordHash: 'argon2-real-hash' }],
    ['a tenant waiting for its first contract (CON-07)', { role: 'TENANT', passwordHash: '!pending-contract-tenant', emailVerifiedAt: null }],
    ['an unverified email', { emailVerifiedAt: null }],
    ['a locked account (AUTH-02)', { isActive: false }],
  ])('AUTH-21: %s gets no code, with the same reply', async (_name, extra) => {
    await googleAccount(extra);
    expect((await askCode()).body).toEqual({ data: null });
    await settle();
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('AUTH-21 / AUTH-16: the staff entry never sends a code', async () => {
    await googleAccount();
    expect((await askCode(PHONE, 'STAFF')).status).toBe(200);
    await settle();
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('AUTH-21 / A-31: a mail failure is not shown to the caller', async () => {
    await googleAccount();
    mailer.send.mockRejectedValue(new Error('provider down'));
    expect((await askCode()).body).toEqual({ data: null });
  });
});

describe('AUTH-21: logging in with the code', () => {
  it('AUTH-21: the right code logs in (session, cookie, last_login_at) and is used up', async () => {
    const row = await googleAccount();
    await askCode();
    const code = await mailedCode();
    const res = await verify(code);
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: row.id, role: 'GUEST', hasPassword: false, googleLinked: true });
    expect(typeof res.body.data.accessToken).toBe('string');
    expect((res.headers['set-cookie'] as unknown as string[]).some(c => c.startsWith('rt='))).toBe(true);
    expect(fake.db.session).toHaveLength(1);
    expect(fake.db.user.find(u => u.id === row.id)!.lastLoginAt).toBeInstanceOf(Date);
    expect(fake.db.emailOtp[0].usedAt).toBeInstanceOf(Date);
    // Single use (AUTH-13).
    expect((await verify(code)).body).toEqual(OTP_INVALID);
  });

  it('AUTH-21: a wrong code and an unknown phone get the same OTP_INVALID, with no session', async () => {
    await googleAccount();
    await askCode();
    const code = await mailedCode();
    expect((await verify(otherCode(code))).body).toEqual(OTP_INVALID);
    const unknown = await http().post('/api/v1/auth/login-code/verify').send({ phone: '0987654321', code });
    expect(unknown.status).toBe(400);
    expect(unknown.body).toEqual(OTP_INVALID);
    expect(fake.db.session).toHaveLength(0);
  });

  it('AUTH-21 / AUTH-13: after 5 wrong tries even the right code is refused', async () => {
    await googleAccount();
    await askCode();
    const code = await mailedCode();
    for (let i = 0; i < 5; i++) expect((await verify(otherCode(code))).status).toBe(400);
    expect((await verify(code)).body).toEqual(OTP_INVALID);
  });

  it('AUTH-21 / AUTH-13: a code older than 5 minutes is refused', async () => {
    await googleAccount();
    await askCode();
    const code = await mailedCode();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
    expect((await verify(code)).body).toEqual(OTP_INVALID);
  });

  it('AUTH-21 / AUTH-02: an account locked after the code was mailed gets ACCOUNT_LOCKED and the code is not used', async () => {
    const row = await googleAccount();
    await askCode();
    const code = await mailedCode();
    fake.db.user.find(u => u.id === row.id)!.isActive = false;
    const res = await verify(code);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(fake.db.emailOtp[0].usedAt).toBeNull();
    expect(fake.db.session).toHaveLength(0);
  });

  it('AUTH-21 / AUTH-16: a guest at the tenant entry and a tenant at the staff entry get WRONG_PORTAL, no session', async () => {
    const row = await googleAccount();
    await askCode();
    let code = await mailedCode();
    expect((await verify(code, { portal: 'TENANT' })).body.error.code).toBe('WRONG_PORTAL');
    fake.db.user.find(u => u.id === row.id)!.role = 'TENANT';
    mailer.send.mockClear();
    fake.db.emailOtp.splice(0); // a fresh code without waiting the 60 s resend gap
    await askCode();
    code = await mailedCode();
    expect((await verify(code, { portal: 'STAFF' })).body.error.code).toBe('WRONG_PORTAL');
    expect(fake.db.session).toHaveLength(0);
  });

  it('AUTH-21 / CON-07: a guest that became a tenant logs in at the tenant entry as a tenant', async () => {
    const row = await googleAccount();
    await askCode();
    const code = await mailedCode();
    fake.db.user.find(u => u.id === row.id)!.role = 'TENANT';
    const res = await verify(code, { portal: 'TENANT' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('TENANT');
  });

  it('LOC-02: OTP_INVALID answers in English with Accept-Language: en', async () => {
    const res = await verify('123456', {}, 'en');
    expect(res.body).toEqual({ error: { code: 'OTP_INVALID', message: 'The verification code is incorrect or has expired' } });
  });
});

describe('D-51: a Google account has no password', () => {
  it('D-51: /auth/me says hasPassword false for a Google account and true for a password account', async () => {
    const row = await googleAccount();
    const tokens = app.get(TokenService);
    const me = (u: Row) => tokens.signAccessToken(u as never).then(t => http().get('/api/v1/auth/me').set('Authorization', 'Bearer ' + t));
    expect((await me(fake.db.user.find(u => u.id === row.id)!)).body.data.hasPassword).toBe(false);
    expect((await me(fake.account('guest'))).body.data.hasPassword).toBe(true);
  });

  it('AUTH-07 / D-51: "Quên mật khẩu" for a Google account answers 200 and sends no link', async () => {
    await googleAccount();
    const res = await http().post('/api/v1/auth/forgot-password').send({ phone: PHONE });
    expect(res.status).toBe(200);
    await settle();
    expect(fake.db.passwordResetToken).toHaveLength(0);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('AUTH-07 / CON-07: a password account still gets its link (only Google accounts are skipped)', async () => {
    Object.assign(fake.account('guest'), { email: 'guest@example.com' });
    const res = await http().post('/api/v1/auth/forgot-password').send({ phone: '0900000006' });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(fake.db.passwordResetToken).toHaveLength(1));
    expect(fake.db.passwordResetToken[0].userId).toBe(IDS.users.guest);
  });
});
