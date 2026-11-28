import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 8; // AUTH-03
// CON-07: a new tenant has no usable password until their first contract is signed.
export const PENDING_TENANT_PASSWORD_HASH = '!pending-contract-tenant';
// AUTH-18, D-51: an account made through Google never has a password; it logs in with Google or a mailed code (AUTH-21).
export const GOOGLE_ONLY_PASSWORD_HASH = '!google-only-account';
// AUTH-22: an account its owner deleted; locked and anonymised forever.
export const DELETED_ACCOUNT_PASSWORD_HASH = '!deleted-account';

// Placeholders are not argon2 hashes, so they can never match a typed password.
export const isUnusablePasswordHash = (hash: string): boolean =>
  hash === PENDING_TENANT_PASSWORD_HASH || hash === GOOGLE_ONLY_PASSWORD_HASH || hash === DELETED_ACCOUNT_PASSWORD_HASH;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

// A broken or empty hash is "no match", never an error.
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}
