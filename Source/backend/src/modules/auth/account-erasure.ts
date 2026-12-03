import type { Prisma } from '@prisma/client';
import { DELETED_ACCOUNT_PASSWORD_HASH } from '../../common/crypto/password.js';
import { anonymisedPhone, DELETED_ACCOUNT_NAME, DELETED_ACCOUNT_VIEWING_NOTE } from '../../common/deleted-account.js';

// Personal values an audit row of an account may hold (manager.create, user.update, user.unlink_google...).
const PERSONAL_KEYS = ['phone', 'email', 'fullName', 'googleEmail', 'contactPhone', 'zaloUrl', 'facebookUrl', 'gender', 'dateOfBirth'];
export const MASKED_VALUE = '(đã xóa)';

function mask(value: Prisma.JsonValue | null): { value: Prisma.JsonValue | null; changed: boolean } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { value, changed: false };
  let changed = false;
  const out: Record<string, Prisma.JsonValue> = {};
  for (const [key, v] of Object.entries(value)) {
    const hide = PERSONAL_KEYS.includes(key) && v !== null;
    out[key] = hide ? MASKED_VALUE : (v as Prisma.JsonValue);
    changed ||= hide;
  }
  return { value: out, changed };
}

/**
 * AUTH-22 and ACC-06 (D-51, D-52): locks the account forever and anonymises it, cancels its open viewings, ends its
 * sessions and reset links, and masks the personal values of its earlier audit rows (A-33). Rows with history stay
 * (G-05). The caller holds the account row lock and has checked who may be deleted; returns the cancelled viewings.
 */
export async function eraseAccount(tx: Prisma.TransactionClient, id: number, now: Date): Promise<number> {
  const { count } = await tx.viewing.updateMany({
    where: { userId: id, status: { in: ['NEW', 'CONFIRMED'] } },
    data: { status: 'CANCELLED', handledById: null, outcomeNote: DELETED_ACCOUNT_VIEWING_NOTE },
  });
  await tx.user.update({
    where: { id },
    data: {
      fullName: DELETED_ACCOUNT_NAME, phone: anonymisedPhone(id), email: null, emailVerifiedAt: null,
      googleSub: null, googleEmail: null, contactPhone: null, zaloUrl: null, facebookUrl: null, gender: null, dateOfBirth: null,
      passwordHash: DELETED_ACCOUNT_PASSWORD_HASH, mustChangePassword: false, isActive: false,
    },
  });
  await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
  await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } });
  const rows = await tx.auditLog.findMany({ where: { entity: 'user', entityId: id }, select: { id: true, before: true, after: true } });
  for (const row of rows) {
    const before = mask(row.before), after = mask(row.after);
    if (!before.changed && !after.changed) continue;
    await tx.auditLog.update({
      where: { id: row.id },
      data: { before: before.value as Prisma.InputJsonValue, after: after.value as Prisma.InputJsonValue },
    });
  }
  return count;
}
