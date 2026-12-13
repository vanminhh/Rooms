import type { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { ErrorCode } from '../../common/errors/error-code.js';

function idOf(value: Prisma.JsonValue): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return typeof value.id === 'number' && Number.isInteger(value.id) ? value.id : null;
}

export async function buildingReplayExists(tx: Prisma.TransactionClient, value: Prisma.JsonValue): Promise<boolean> {
  const id = idOf(value);
  return id !== null && !!await tx.building.findUnique({ where: { id }, select: { id: true } });
}

export async function roomBulkReplayExists(tx: Prisma.TransactionClient, value: Prisma.JsonValue): Promise<boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.created)) return false;
  const ids = value.created.map(idOf);
  if (!ids.length || ids.some(id => id === null)) return false;
  return await tx.room.count({ where: { id: { in: ids as number[] } } }) === ids.length;
}

export async function pricingReplayExists(tx: Prisma.TransactionClient, value: Prisma.JsonValue, type: 'room' | 'rate', actor: AuthUser): Promise<boolean> {
  const id = idOf(value);
  if (id === null) return false;
  if (actor.role === 'MANAGER') {
    if (type === 'room') {
      const row = await tx.roomPrice.findUnique({ where: { id }, select: { room: { select: {
        buildingId: true, building: { select: { isActive: true, managerId: true } },
      } } } });
      if (!row) return false;
      if (!row.room.building.isActive || row.room.building.managerId !== actor.id ||
          !(actor.buildingIds ?? []).includes(row.room.buildingId)) throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
      return true;
    }
    const row = await tx.ratePlan.findUnique({ where: { id }, select: { building: { select: { id: true, isActive: true, managerId: true } } } });
    if (!row) return false;
    if (!row.building.isActive || row.building.managerId !== actor.id || !(actor.buildingIds ?? []).includes(row.building.id)) {
      throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
    }
    return true;
  }
  return type === 'room'
    ? !!await tx.roomPrice.findUnique({ where: { id }, select: { id: true } })
    : !!await tx.ratePlan.findUnique({ where: { id }, select: { id: true } });
}
