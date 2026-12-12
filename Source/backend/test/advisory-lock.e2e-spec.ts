import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { lockAdvisoryKey } from '../src/common/prisma/advisory-lock.js';

// Uses unique advisory-lock keys only; this test does not write or change DB rows.
describe('BLD-12/BLD-09/BANK-09: PostgreSQL advisory locks through Prisma', () => {
  const db = new PrismaClient({ transactionOptions: { maxWait: 10_000, timeout: 60_000 } });
  afterAll(async () => { await db.$disconnect(); });

  it('decodes both lock modes and preserves exclusive/shared exclusion', async () => {
    for (const mode of ['exclusive', 'shared'] as const) {
      const namespace = `rooms.test.${randomUUID()}`;
      const key = 'account';
      const ready = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const owner = db.$transaction(async tx => {
        await lockAdvisoryKey(tx, namespace, key, mode);
        ready.resolve();
        await release.promise;
      }).catch(error => { ready.reject(error); throw error; });

      try {
        await ready.promise;
        const [attempt] = await db.$transaction(tx => mode === 'exclusive'
          ? tx.$queryRaw<Array<{ acquired: boolean }>>`SELECT pg_try_advisory_xact_lock_shared(hashtext(${namespace}), hashtext(${key})) AS acquired`
          : tx.$queryRaw<Array<{ acquired: boolean }>>`SELECT pg_try_advisory_xact_lock(hashtext(${namespace}), hashtext(${key})) AS acquired`);
        expect(attempt.acquired).toBe(false);
      } finally {
        release.resolve();
        await owner;
      }
    }
  });
});
