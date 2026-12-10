import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { GOOGLE_ONLY_PASSWORD_HASH } from '../../common/crypto/password.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { createFakePrisma, type FakePrisma } from '../../../test/fixtures/fake-prisma.js';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { MailerService } from '../mailer/mailer.service.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describe('AUTH-07: recovery by phone or account email', () => {
  let app: INestApplication;
  let fake: FakePrisma;
  let mailer: { send: ReturnType<typeof vi.fn> };
  let originalAppUrl: string | undefined;

  beforeEach(async () => {
    originalAppUrl = process.env.APP_URL;
    process.env.APP_URL = 'https://rooms.example';
    fake = await createFakePrisma();
    Object.assign(fake.account('guest'), { email: 'guest@example.com', emailVerifiedAt: new Date() });
    mailer = { send: vi.fn().mockResolvedValue(undefined) };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(fake)
      .overrideProvider(MailerService).useValue(mailer)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  });

  const request = (body: unknown) => inProcessHttp(app, 'POST', '/api/v1/auth/forgot-password', body);

  it('sends a single-use reset link to the same account email through either identifier', async () => {
    const byPhone = await request({ phone: '0900000006' });
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
    const byEmail = await request({ email: '  GUEST@EXAMPLE.COM  ' });
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(2));
    expect(byPhone.body).toEqual(byEmail.body);
    for (const [mail] of mailer.send.mock.calls) {
      expect(mail.to).toBe('guest@example.com');
      expect(mail.text).toMatch(/https:\/\/rooms\.example\/quen-mat-khau\?token=/);
    }
    expect(fake.db.passwordResetToken).toHaveLength(2);
    expect(fake.db.passwordResetToken[0].usedAt).toBeInstanceOf(Date);
    expect(fake.db.passwordResetToken[1].usedAt).toBeNull();
  });

  it('returns the same response without sending for unknown, locked, unverified guest or Google-only accounts', async () => {
    const unknown = await request({ email: 'unknown@example.com' });
    fake.account('guest').isActive = false;
    const locked = await request({ email: 'guest@example.com' });
    fake.account('guest').isActive = true;
    fake.account('guest').emailVerifiedAt = null;
    const unverified = await request({ email: 'guest@example.com' });
    fake.account('guest').emailVerifiedAt = new Date();
    fake.account('guest').passwordHash = GOOGLE_ONLY_PASSWORD_HASH;
    const googleOnly = await request({ email: 'guest@example.com' });
    for (const result of [unknown, locked, unverified, googleOnly]) {
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ data: null });
    }
    expect(mailer.send).not.toHaveBeenCalled();
    expect(fake.db.passwordResetToken).toHaveLength(0);
  });

  it('allows the Boss to recover by either identifier without email verification', async () => {
    Object.assign(fake.account('boss'), { email: 'boss@example.com', emailVerifiedAt: null });
    expect((await request({ phone: '0900000001' })).status).toBe(200);
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
    expect((await request({ email: 'boss@example.com' })).status).toBe(200);
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(2));
    expect(mailer.send.mock.calls.map(([mail]) => mail.to)).toEqual(['boss@example.com', 'boss@example.com']);
    const token = /quen-mat-khau\?token=([^\s]+)/.exec(mailer.send.mock.calls[1][0].text)?.[1];
    expect(token).toBeDefined();
    const reset = () => inProcessHttp(app, 'POST', '/api/v1/auth/reset-password', { token, newPassword: 'BossNewPassword123' });
    expect((await reset()).status).toBe(200);
    expect((await reset()).status).toBe(400);
  });

  it.each(['manager1', 'tenant'] as const)('does not send to an unverified %s through either identifier', async who => {
    const account = fake.account(who);
    Object.assign(account, { email: `${who}@example.com`, emailVerifiedAt: null });
    expect((await request({ phone: account.phone })).status).toBe(200);
    expect((await request({ email: account.email })).status).toBe(200);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('rejects older links issued to an account whose email is still unverified', async () => {
    const token = 'an-older-reset-token';
    Object.assign(fake.account('manager1'), { email: 'manager@example.com', emailVerifiedAt: null });
    await fake.passwordResetToken.create({ data: {
      userId: fake.account('manager1').id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 60_000),
    } });
    const result = await inProcessHttp(app, 'POST', '/api/v1/auth/reset-password', { token, newPassword: 'TestPassword123' });
    expect(result.status).toBe(400);
    expect(fake.db.passwordResetToken[0].usedAt).toBeNull();
  });

  it('validates missing, malformed and conflicting identifiers', async () => {
    for (const body of [{}, { email: 'invalid' }, { email: null }, { phone: null }, { phone: '0900000006', email: 'guest@example.com' }]) {
      const result = await request(body);
      expect(result.status, JSON.stringify(body)).toBe(400);
    }
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('shares the five-request limit across phone and email for the same account', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await request(i % 2 ? { email: 'guest@example.com' } : { phone: '0900000006' })).status).toBe(200);
      await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(i + 1));
    }
    expect((await request({ email: 'guest@example.com' })).body).toEqual({ data: null });
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(mailer.send).toHaveBeenCalledTimes(5);
  });

  it('does not extend the limit when switching identifiers while blocked', async () => {
    const start = Date.parse('2026-12-10T03:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(start);
      await request({ phone: '0900000006' });
      await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(i + 1));
    }
    vi.setSystemTime(start + 14 * 60_000);
    for (let i = 0; i < 5; i++) await request({ email: 'guest@example.com' });
    expect(mailer.send).toHaveBeenCalledTimes(5);
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(start + 15 * 60_000);
      await request({ email: 'guest@example.com' });
      await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(i + 6));
    }
  });

  it('rechecks guest email verification before issuing a queued link', async () => {
    const original = fake.$transaction.bind(fake);
    let resolveTransaction!: () => void;
    const finished = new Promise<void>(resolve => { resolveTransaction = resolve; });
    fake.$transaction = async function<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
      fake.$transaction = original;
      fake.account('guest').emailVerifiedAt = null;
      try { return await original(work); } finally { resolveTransaction(); }
    };
    expect((await request({ email: 'guest@example.com' })).status).toBe(200);
    await finished;
    expect(fake.db.passwordResetToken).toHaveLength(0);
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
