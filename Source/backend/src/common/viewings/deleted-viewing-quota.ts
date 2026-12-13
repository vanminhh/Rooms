import type { Prisma } from '@prisma/client';
import { deletedViewingQuotaKey } from '../building-deletion/markers.js';

// VIEW-02/D-71: counts from deleted buildings still consume the same Hanoi-day quota.
export async function deletedViewingCount(tx: Prisma.TransactionClient, userId: number, day: Date): Promise<number> {
  const row = await tx.setting.findUnique({ where: { key: deletedViewingQuotaKey(userId, day) }, select: { value: true } });
  if (!row) return 0;
  if (typeof row.value !== 'number' || !Number.isSafeInteger(row.value) || row.value < 0) {
    throw new Error('Invalid deleted-viewing quota');
  }
  return row.value;
}

// Call under the exclusive viewing mapping lock in the same transaction as deletion.
export async function preserveDeletedViewingCount(tx: Prisma.TransactionClient, userId: number, day: Date, count: number): Promise<void> {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Invalid viewing count');
  const key = deletedViewingQuotaKey(userId, day);
  const current = await deletedViewingCount(tx, userId, day);
  await tx.setting.upsert({ where: { key }, create: { key, value: current + count }, update: { value: current + count } });
}
