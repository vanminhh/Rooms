import type { Prisma } from '@prisma/client';

// PostgreSQL's advisory-lock functions return void. Cast it to text so Prisma
// can decode the result while keeping the lock until the transaction finishes.
export async function lockAdvisoryKey(
  tx: Prisma.TransactionClient, namespace: string, key: string, mode: 'exclusive' | 'shared' = 'exclusive',
): Promise<void> {
  if (mode === 'shared') {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${namespace}), hashtext(${key}))::text AS lock`;
  } else {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${namespace}), hashtext(${key}))::text AS lock`;
  }
}
