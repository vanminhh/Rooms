import { HttpException } from '@nestjs/common';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { GoogleService } from './google.service.js';

// AUTH-19 (D-50). Real GoogleService and real google-auth-library checks; only the download of Google's keys
// (the network edge) is replaced by a key made here. Expected codes come from docs/spec/10-auth.md AUTH-19.

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const KID = 'test-kid';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = publicKey.export({ type: 'spki', format: 'pem' }).toString();

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
function idToken(claims: Record<string, unknown>, key = privateKey): string {
  const now = Math.floor(Date.now() / 1000);
  const body = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234567890', email: 'Khach.Google@Gmail.com',
    email_verified: true, name: '  Nguyễn Google  ', iat: now, exp: now + 3600, ...claims };
  const signed = `${b64({ alg: 'RS256', kid: KID, typ: 'JWT' })}.${b64(body)}`;
  return `${signed}.${createSign('RSA-SHA256').update(signed).sign(key).toString('base64url')}`;
}

const codeOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : undefined;
  return { status: e instanceof HttpException ? e.getStatus() : 0, code: typeof r === 'string' ? r : (r as { message?: string })?.message };
};
async function failure(service: GoogleService, token: string) {
  try { await service.verify(token); } catch (e) { return codeOf(e); }
  throw new Error('expected a refusal');
}

let service: GoogleService;
let certs: MockInstance;
let saved: string | undefined;
beforeEach(() => {
  saved = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
  service = new GoogleService();
  certs = vi.spyOn(service.client, 'getFederatedSignonCertsAsync').mockResolvedValue({ certs: { [KID]: PEM } } as never);
});
afterEach(() => {
  if (saved === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = saved;
});

describe('AUTH-19: Google ID token check', () => {
  it('AUTH-19: a valid token gives sub, the email in lower case and the trimmed name', async () => {
    await expect(service.verify(idToken({}))).resolves.toEqual({ sub: '1234567890', email: 'khach.google@gmail.com', name: 'Nguyễn Google' });
  });

  it('AUTH-19: issuer without https is also Google', async () => {
    await expect(service.verify(idToken({ iss: 'accounts.google.com' }))).resolves.toMatchObject({ sub: '1234567890' });
  });

  it('AUTH-19: Google sends no name -> name is null (the FE asks for it)', async () => {
    await expect(service.verify(idToken({ name: undefined }))).resolves.toMatchObject({ name: null });
  });

  it.each([
    ['another audience', { aud: 'someone-else.apps.googleusercontent.com' }],
    ['another issuer', { iss: 'https://evil.example.com' }],
    ['an expired token', { iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }],
    ['email_verified = false', { email_verified: false }],
    ['email_verified missing', { email_verified: undefined }],
    ['no email', { email: undefined }],
    ['no sub', { sub: undefined }],
  ])('AUTH-19: %s -> GOOGLE_TOKEN_INVALID 401', async (_name, claims) => {
    expect(await failure(service, idToken(claims))).toEqual({ status: 401, code: 'GOOGLE_TOKEN_INVALID' });
  });

  it('AUTH-19: a token signed by another key -> GOOGLE_TOKEN_INVALID 401', async () => {
    expect(await failure(service, idToken({}, other.privateKey))).toEqual({ status: 401, code: 'GOOGLE_TOKEN_INVALID' });
  });

  it('AUTH-19: garbage -> GOOGLE_TOKEN_INVALID 401, and the error never carries the token', async () => {
    const res = await failure(service, 'not.a.jwt');
    expect(res).toEqual({ status: 401, code: 'GOOGLE_TOKEN_INVALID' });
    expect(JSON.stringify(res)).not.toContain('not.a.jwt');
  });

  it('AUTH-19: without GOOGLE_CLIENT_ID -> GOOGLE_UNAVAILABLE 503 and Google is not called', async () => {
    process.env.GOOGLE_CLIENT_ID = '  ';
    expect(await failure(service, idToken({}))).toEqual({ status: 503, code: 'GOOGLE_UNAVAILABLE' });
    expect(certs).not.toHaveBeenCalled();
  });

  it('AUTH-19: Google keys cannot be downloaded -> GOOGLE_UNAVAILABLE 503', async () => {
    certs.mockRejectedValue(new Error('ECONNRESET'));
    expect(await failure(service, idToken({}))).toEqual({ status: 503, code: 'GOOGLE_UNAVAILABLE' });
  });
});
