import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/guards/auth.decorators.js';

// The personal queue also includes assigned work that cannot be reached through a building picker.
export function publicInquiryScope(actor: AuthUser, buildingId: number | undefined, personal: boolean): Prisma.PublicInquiryWhereInput {
  const recipientId = personal || actor.role !== 'BOSS' ? actor.id : undefined;
  if (!personal || buildingId === undefined) return { recipientId, buildingId };
  const choices: Prisma.PublicInquiryWhereInput[] = [{ buildingId }, { buildingId: null }];
  if (actor.role === 'MANAGER' && actor.buildingIds) {
    choices.push({ taskId: { not: null }, buildingId: { notIn: actor.buildingIds } });
  }
  return { recipientId, OR: choices };
}
