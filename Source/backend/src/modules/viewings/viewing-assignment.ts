import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { assertViewingScope, viewingBossId, viewingHolds } from './viewing-reservations.js';

const staff = { id: true, isActive: true, fullName: true } as const;
type StaffActor = Pick<AuthUser, 'id' | 'role'>;

export async function previewViewingAssignment(
  tx: Prisma.TransactionClient, actor: StaffActor, viewingId: number, assigneeId: number,
) {
  const row = await tx.viewing.findUnique({
    where: { id: viewingId },
    select: {
      status: true, visitAt: true, visitDate: true, timeSlot: true, assignee: { select: staff },
      room: { select: { code: true, buildingId: true, building: { select: {
        name: true, managerId: true, isActive: true, manager: { select: staff },
      } } } },
    },
  });
  if (!row) throw new NotFoundException(ErrorCode.NOT_FOUND);
  assertViewingScope(actor, row.room);
  if (row.status !== 'NEW' && row.status !== 'CONFIRMED') throw new ConflictException(ErrorCode.CONFLICT_STATE);
  const assignee = await tx.user.findFirst({ where: { id: assigneeId, role: 'MANAGER', isActive: true }, select: staff });
  if (!assignee) throw new NotFoundException(ErrorCode.NOT_FOUND);
  const manager = row.room.building.manager;
  const responsible = row.assignee?.isActive ? row.assignee : manager?.isActive ? manager
    : await tx.user.findFirst({ where: { role: 'BOSS', isActive: true }, select: staff });
  if (!responsible || responsible.id === assignee.id) throw new ConflictException(ErrorCode.CONFLICT_STATE);
  // Reassignment changes only the host. Existing guest capacity at this building stays the same.
  if (row.visitAt) {
    const holds = await viewingHolds(tx, row.visitAt, row.visitAt, await viewingBossId(tx));
    if (holds.some(hold => hold.buildingId !== row.room.buildingId && hold.responsibleId === assignee.id)) {
      throw new ConflictException(ErrorCode.VIEWING_TIME_TAKEN);
    }
  }
  return {
    viewingId, roomCode: row.room.code, buildingName: row.room.building.name,
    visitAt: row.visitAt, visitDate: row.visitDate, timeSlot: row.timeSlot,
    responsibleId: responsible.id, responsibleName: responsible.fullName,
    assigneeId: assignee.id, assigneeName: assignee.fullName,
  };
}

export async function assignViewing(
  tx: Prisma.TransactionClient, actor: StaffActor, viewingId: number, assigneeId: number, expectedResponsibleId: number,
) {
  // Bookings, reschedules and manager changes all take this lock before reading host availability.
  await lockViewingMapping(tx, true);
  await tx.$queryRaw`SELECT id FROM viewings WHERE id = ${viewingId} FOR UPDATE`;
  const assignment = await previewViewingAssignment(tx, actor, viewingId, assigneeId);
  if (assignment.responsibleId !== expectedResponsibleId) throw new ConflictException(ErrorCode.CONFLICT_STATE);
  await tx.viewing.update({ where: { id: viewingId }, data: { assigneeId } });
  return assignment;
}
