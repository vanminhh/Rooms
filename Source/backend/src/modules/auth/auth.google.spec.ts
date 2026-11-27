import { type INestApplication, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { sha256Hex } from '../../common/crypto/token.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { createFakePrisma, type FakePrisma, IDS, type Row } from '../../../test/fixtures/fake-prisma.js';
import { GoogleService, type GoogleIdentity } from './google.service.js';
import { TokenService } from './token.service.js';

// D-50, AUTH-17..AUTH-20, A-30 (owner 27/11/2026). Expected values come from docs/spec/10-auth.md, 00-overview D-50 / A-30
// and the GOOGLE_* rows of 01-architecture#error-codes; the Vietnamese wording is the [ASSUMPTION] of PLAN.md §2.4.
// Outside edges replaced: PrismaService -> in-memory fake (the DB), GoogleService -> a table of checked identities
// (Google; the real token check is google.service.spec.ts). Everything else is the real AppModule.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SECRET = 'auth-google-spec-secret-0123456789abcdef-01';
const GOOGLE_ONLY = '!google-only-account';
const err = (code: string, message: string, fields?: Record<string, string>) => ({ error: fields ? { code, message, fields } : { code, message } });
const NOT_ALLOWED = err('GOOGLE_NOT_ALLOWED', 'Tài khoản quản lý không dùng đăng nhập Google. Hãy đăng nhập bằng số điện thoại và mật khẩu.');
const TOKEN_INVALID = err('GOOGLE_TOKEN_INVALID', 'Không xác minh được tài khoản Google. Vui lòng thử lại.');
const ALREADY_LINKED = err('GOOGLE_ALREADY_LINKED', 'Tài khoản Google này đã được liên kết với tài khoản khác');
const PHONE_TAKEN = err('PHONE_TAKEN', 'Số điện thoại đã được sử dụng',
  { phone: 'Số điện thoại đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi bấm "Liên kết Google"' });
const GMAIL_TAKEN = err('EMAIL_TAKEN', 'Email đã được dùng cho tài khoản khác',
  { email: 'Gmail này đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi vào Tài khoản → Liên kết Google.' });
const EMAIL_TAKEN = err('EMAIL_TAKEN', 'Email đã được dùng cho tài khoản khác',
  { email: 'Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi bấm "Liên kết Google"' });

// idToken -> what Google confirmed. A token missing here is one Google refused.
const GOOGLE: Record<string, GoogleIdentity> = {
  newcomer: { sub: 'g-new', email: 'khach.moi@gmail.com', name: 'Khách Mới' },
  sameEmailAsGuest: { sub: 'g-other', email: 'guest@example.com', name: 'Đỗ Thị Khách' },
  guest: { sub: 'g-guest', email: 'guest.google@gmail.com', name: 'Đỗ Thị Khách' },
  tenant: { sub: 'g-tenant', email: 'an.google@gmail.com', name: 'Nguyễn Văn An' },
  manager: { sub: 'g-manager', email: 'ha.google@gmail.com', name: 'Nguyễn Thu Hà' },
  locked: { sub: 'g-locked', email: 'binh.google@gmail.com', name: null },
};
const verify = vi.fn(async (token: string) => {
  const id = GOOGLE[token];
  if (!id) throw new UnauthorizedException(ErrorCode.GOOGLE_TOKEN_INVALID);
  return id;
});

let app: INestApplication;
let fake: FakePrisma;
let saved: string | undefined;

beforeEach(async () => {
  saved = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  verify.mockClear();
  fake = await createFakePrisma();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService).useValue(fake)
    .overrideProvider(GoogleService).useValue({ verify })
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
  if (saved === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = saved;
});

const post = (path: string, body: object, bearer?: string, lang?: string) => {
  let req = request(app.getHttpServer()).post('/api/v1/auth' + path);
  if (bearer) req = req.set('Authorization', 'Bearer ' + bearer);
  if (lang) req = req.set('Accept-Language', lang);
  return req.send(body);
};
const link = (who: keyof typeof IDS.users, key: string, sub = GOOGLE[key].sub, email = GOOGLE[key].email) =>
  Object.assign(fake.account(who), { googleSub: sub, googleEmail: email });
const tokenFor = (row: Row) => app.get(TokenService).signAccessToken(row as never);
const users = () => fake.db.user.length;
const hasCookie = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.some(c => c.startsWith('rt=')) ?? false;
async function signupToken(key = 'newcomer'): Promise<string> {
  const res = await post('/google', { idToken: key });
  expect(res.body.data.status).toBe('NEEDS_PROFILE');
  return res.body.data.signupToken;
}
const complete = (token: string, phone = '0912345678', fullName = 'Khách Mới', lang?: string) =>
  post('/google/complete', { signupToken: token, phone, fullName }, undefined, lang);

describe('AUTH-17: who logs in with Google', () => {
  it('AUTH-17: a linked GUEST logs in: session, cookie and last_login_at', async () => {
    link('guest', 'guest');
    const res = await post('/google', { idToken: 'guest' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'LOGGED_IN', user: { id: IDS.users.guest, role: 'GUEST', googleLinked: true } });
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(hasCookie(res)).toBe(true);
    expect(fake.db.session).toHaveLength(1);
    expect(fake.account('guest').lastLoginAt).toBeInstanceOf(Date);
  });

  it('AUTH-17 / AUTH-16: a linked TENANT logs in at the tenant entry', async () => {
    link('tenant', 'tenant');
    const res = await post('/google', { idToken: 'tenant', portal: 'TENANT' });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ role: 'TENANT' });
  });

  it('AUTH-17 / AUTH-16: a linked GUEST at the tenant entry gets WRONG_PORTAL and no session', async () => {
    link('guest', 'guest');
    const res = await post('/google', { idToken: 'guest', portal: 'TENANT' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('WRONG_PORTAL');
    expect(fake.db.session).toHaveLength(0);
    expect(hasCookie(res)).toBe(false);
  });

  it('AUTH-17: the staff entry refuses Google before the token is checked', async () => {
    const res = await post('/google', { idToken: 'tenant', portal: 'STAFF' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(NOT_ALLOWED);
    expect(verify).not.toHaveBeenCalled();
  });

  it('AUTH-17: a MANAGER row holding a Google link is still refused, with no session', async () => {
    link('manager1', 'manager');
    const res = await post('/google', { idToken: 'manager' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(NOT_ALLOWED);
    expect(fake.db.session).toHaveLength(0);
  });

  it('AUTH-17 / AUTH-02: a locked linked tenant gets ACCOUNT_LOCKED', async () => {
    link('lockedTenant', 'locked');
    const res = await post('/google', { idToken: 'locked' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('AUTH-17: an unknown entry value is VALIDATION_FAILED', async () => {
    const res = await post('/google', { idToken: 'guest', portal: 'ADMIN' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { portal: 'Lối vào không hợp lệ' } });
  });

  it('AUTH-17 / AUTH-19: a token Google refused -> GOOGLE_TOKEN_INVALID', async () => {
    const res = await post('/google', { idToken: 'forged' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual(TOKEN_INVALID);
  });

  it('LOC-02: the Google codes answer in English with Accept-Language: en', async () => {
    const res = await post('/google', { idToken: 'tenant', portal: 'STAFF' }, undefined, 'en');
    expect(res.body).toEqual({ error: { code: 'GOOGLE_NOT_ALLOWED',
      message: 'Staff accounts do not use Google sign-in. Please sign in with your phone number and password.' } });
  });
});

describe('AUTH-18: Google sign-up', () => {
  it('AUTH-18: no account with this Google -> NEEDS_PROFILE, nothing created, no cookie', async () => {
    const before = users();
    const res = await post('/google', { idToken: 'newcomer' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'NEEDS_PROFILE', email: 'khach.moi@gmail.com', fullName: 'Khách Mới' });
    expect(new JwtService().decode(res.body.data.signupToken)).toMatchObject({ typ: 'google_signup', sub: 'g-new' });
    expect(users()).toBe(before);
    expect(hasCookie(res)).toBe(false);
    expect(fake.db.session).toHaveLength(0);
  });

  it('AUTH-17 / AUTH-14: a Gmail that already has a verified account -> EMAIL_TAKEN at the button, no login, no link (owner 28/11/2026)', async () => {
    const before = users();
    const res = await post('/google', { idToken: 'sameEmailAsGuest' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(GMAIL_TAKEN);
    expect(fake.db.session).toHaveLength(0);
    expect(fake.account('guest').googleSub).toBeNull();
    expect(users()).toBe(before);
  });

  it('AUTH-17: the Gmail of a tenant created by staff is refused the same way', async () => {
    fake.account('tenant').email = 'an.google@gmail.com';
    const res = await post('/google', { idToken: 'tenant' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(GMAIL_TAKEN);
  });

  it('AUTH-17 / AUTH-11: the Gmail of a never-verified self-registered account does not stop the sign-up', async () => {
    await fake.user.create({ data: { role: 'GUEST', phone: '0912000002', fullName: 'Chưa xác minh',
      email: 'khach.moi@gmail.com', passwordHash: 'old-hash', emailVerifiedAt: null } });
    const res = await post('/google', { idToken: 'newcomer' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('NEEDS_PROFILE');
  });

  it('LOC-02: the Gmail advice is in English with Accept-Language: en', async () => {
    const res = await post('/google', { idToken: 'sameEmailAsGuest' }, undefined, 'en');
    expect(res.body.error.fields).toEqual({ email: 'This Gmail already has an account. Sign in with your password, then go to Account → Link Google.' });
  });

  it('AUTH-18: complete creates a verified GUEST with no usable password, logs in, and the next Google login goes straight in', async () => {
    const res = await complete(await signupToken(), '0912345678', '  Khách Mới  ');
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ role: 'GUEST', phone: '0912345678', fullName: 'Khách Mới', email: 'khach.moi@gmail.com',
      emailVerified: true, mustChangePassword: false, googleLinked: true, googleEmail: 'khach.moi@gmail.com' });
    expect(hasCookie(res)).toBe(true);
    const row = fake.db.user.find(u => u.phone === '0912345678')!;
    expect(row).toMatchObject({ googleSub: 'g-new', passwordHash: GOOGLE_ONLY, mustChangePassword: false, locale: 'vi' });
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
    const again = await post('/google', { idToken: 'newcomer' });
    expect(again.body.data).toMatchObject({ status: 'LOGGED_IN', user: { id: row.id } });
  });

  it('AUTH-15 / AUTH-18: the language in use becomes the account locale', async () => {
    await complete(await signupToken(), '0912345678', 'Khách Mới', 'en');
    expect(fake.db.user.find(u => u.phone === '0912345678')).toMatchObject({ locale: 'en' });
  });

  it('AUTH-18 / AUTH-11: the phone of a tenant created by staff -> PHONE_TAKEN with the link hint, nothing changes', async () => {
    const before = users();
    const res = await complete(await signupToken(), '0900000004');
    expect(res.status).toBe(409);
    expect(res.body).toEqual(PHONE_TAKEN);
    expect(users()).toBe(before);
    expect(fake.account('tenant').googleSub).toBeNull();
  });

  it('AUTH-18 / AUTH-11: the phone of a never-verified self-registered account replaces it (same id)', async () => {
    const old = await fake.user.create({ data: { role: 'GUEST', phone: '0912000001', fullName: 'Chưa xác minh',
      email: 'cu@example.com', passwordHash: 'old-hash', emailVerifiedAt: null } });
    const res = await complete(await signupToken(), '0912000001');
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(old.id);
    expect(fake.db.user.find(u => u.id === old.id)).toMatchObject({ email: 'khach.moi@gmail.com', googleSub: 'g-new',
      passwordHash: GOOGLE_ONLY, fullName: 'Khách Mới' });
  });

  it('AUTH-18 / AUTH-11: the email taken by a verified account while the profile was filled -> EMAIL_TAKEN with the link hint', async () => {
    const token = await signupToken();
    await fake.user.create({ data: { role: 'GUEST', phone: '0912000003', fullName: 'Nhanh tay',
      email: 'khach.moi@gmail.com', passwordHash: 'x', emailVerifiedAt: new Date() } });
    const res = await complete(token, '0912345678');
    expect(res.status).toBe(409);
    expect(res.body).toEqual(EMAIL_TAKEN);
  });

  it('AUTH-18: the same sign-up token twice -> GOOGLE_ALREADY_LINKED, one account', async () => {
    const token = await signupToken();
    expect((await complete(token)).status).toBe(200);
    const before = users();
    const second = await complete(token, '0912345679');
    expect(second.status).toBe(409);
    expect(second.body).toEqual(ALREADY_LINKED);
    expect(users()).toBe(before);
  });

  it('AUTH-18: an expired sign-up token, an access token and garbage -> GOOGLE_TOKEN_INVALID', async () => {
    const expired = new JwtService().sign({ typ: 'google_signup', sub: 'g-new', email: 'khach.moi@gmail.com', name: null,
      exp: Math.floor(Date.now() / 1000) - 10 }, { secret: SECRET });
    const access = await tokenFor(fake.account('guest'));
    for (const token of [expired, access, 'garbage']) {
      const res = await complete(token);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(TOKEN_INVALID);
    }
  });

  it('AUTH-18: the sign-up token is not an access token', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', 'Bearer ' + await signupToken());
    expect(res.status).toBe(401);
  });

  it.each(['', '09123', '0912 345 678', '091234567890'])('AUTH-18 / G-04: phone %j -> VALIDATION_FAILED', async phone => {
    const res = await complete(await signupToken(), phone);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { phone: 'Số điện thoại không hợp lệ' } });
  });

  it('AUTH-18 / AUTH-01: a Google-only account cannot log in with any password', async () => {
    await complete(await signupToken(), '0912345678');
    const res = await post('/login', { phone: '0912345678', password: GOOGLE_ONLY });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('A-30: calls refused at the staff entry count too', async () => {
    for (let i = 0; i < 20; i++) expect((await post('/google', { idToken: 'tenant', portal: 'STAFF' })).status).toBe(403);
    expect((await post('/google', { idToken: 'newcomer' })).status).toBe(429);
  });

  it('A-30: the 21st Google call from one IP within 15 minutes -> 429', async () => {
    for (let i = 0; i < 20; i++) expect((await post('/google', { idToken: 'newcomer' })).status).toBe(200);
    const res = await post('/google', { idToken: 'newcomer' });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});

describe('AUTH-20: link and unlink', () => {
  beforeEach(() => { fake.account('tenant').mustChangePassword = false; });

  it('AUTH-20: a tenant links Google: googleLinked, Google email shown, account email kept, one audit row, no session revoked', async () => {
    fake.account('tenant').email = 'an@example.com';
    await fake.session.create({ data: { userId: IDS.users.tenant, tokenHash: 'h', expiresAt: new Date(Date.now() + 3_600_000) } });
    const token = await tokenFor(fake.account('tenant'));
    const res = await post('/me/google/link', { idToken: 'tenant' }, token);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ googleLinked: true, googleEmail: 'an.google@gmail.com', email: 'an@example.com' });
    expect(res.body.data).not.toHaveProperty('googleSub');
    expect(fake.db.auditLog.filter(a => a.action === 'user.link_google')).toHaveLength(1);
    expect(fake.db.session.filter(s => s.revokedAt !== null)).toHaveLength(0);
    // Same Google again: nothing changes, no second audit row.
    expect((await post('/me/google/link', { idToken: 'tenant' }, token)).status).toBe(200);
    expect(fake.db.auditLog.filter(a => a.action === 'user.link_google')).toHaveLength(1);
  });

  it('AUTH-20: a GUEST can link too', async () => {
    const res = await post('/me/google/link', { idToken: 'guest' }, await tokenFor(fake.account('guest')));
    expect(res.status).toBe(200);
    expect(res.body.data.googleLinked).toBe(true);
  });

  it('AUTH-20: a Google account linked to someone else -> GOOGLE_ALREADY_LINKED', async () => {
    link('guest', 'tenant');
    const res = await post('/me/google/link', { idToken: 'tenant' }, await tokenFor(fake.account('tenant')));
    expect(res.status).toBe(409);
    expect(res.body).toEqual(ALREADY_LINKED);
  });

  it('AUTH-20: an account already linked to another Google -> GOOGLE_ALREADY_LINKED', async () => {
    link('tenant', 'tenant');
    const res = await post('/me/google/link', { idToken: 'newcomer' }, await tokenFor(fake.account('tenant')));
    expect(res.status).toBe(409);
    expect(fake.account('tenant').googleSub).toBe('g-tenant');
  });

  it('AUTH-20 / SCOPE-01: MANAGER and BOSS cannot link', async () => {
    for (const who of ['manager1', 'boss'] as const) {
      const res = await post('/me/google/link', { idToken: 'manager' }, await tokenFor(fake.account(who)));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it('AUTH-20 / AUTH-07: unlink is refused without a password, allowed after "Quên mật khẩu" sets one', async () => {
    const res = await complete(await signupToken(), '0912345678');
    const row = fake.db.user.find(u => u.phone === '0912345678')!;
    const refused = await post('/me/google/unlink', {}, res.body.data.accessToken);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('CONFLICT_STATE');
    expect(row.googleSub).toBe('g-new');
    // AUTH-07 reset link (the mail itself is not part of this test).
    await fake.passwordResetToken.create({ data: { userId: row.id, tokenHash: sha256Hex('reset-raw'), expiresAt: new Date(Date.now() + 600_000) } });
    expect((await post('/reset-password', { token: 'reset-raw', newPassword: 'MatKhauMoi@2026' })).status).toBe(200);
    expect(row.googleSub).toBe('g-new'); // the link stays after setting a password
    expect((await post('/login', { phone: '0912345678', password: 'MatKhauMoi@2026' })).status).toBe(200);
    const fresh = await tokenFor(fake.db.user.find(u => u.id === row.id)!);
    const ok = await post('/me/google/unlink', {}, fresh);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ googleLinked: false, googleEmail: null });
    expect(row).toMatchObject({ googleSub: null, googleEmail: null });
    expect(fake.db.auditLog.filter(a => a.action === 'user.unlink_google')).toHaveLength(1);
  });
});
