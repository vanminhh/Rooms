import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { compareDates, formatDateOnly, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';

type NewRoomPrice = { roomId: number; price: number };

// ROOM-12: these rooms were inserted in the caller's transaction and have no price
// history. Batch the equivalent PRC-04 proposal/approval and audits so 60 rooms
// do not exceed the remote database's interactive-transaction timeout.
export async function approveNewRoomPricesInTx(
  tx: Prisma.TransactionClient,
  actor: AuthUser,
  entries: NewRoomPrice[],
  effectiveFrom: Date,
  ip?: string,
): Promise<Array<{ roomId: number; roomPriceId: number; status: 'APPROVED' }>> {
  if (actor.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
  if (!entries.length) return [];
  const today = todayHanoi();
  if (compareDates(effectiveFrom, today) < 0) {
    throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: { effectiveFrom: 'Ngày hiệu lực không được trước hôm nay' } });
  }
  const proposals = await tx.roomPrice.createManyAndReturn({
    data: entries.map(({ roomId, price }) => ({ roomId, price, effectiveFrom, status: 'PENDING', proposedById: actor.id })),
    select: { id: true, roomId: true, price: true },
  });
  const reviewedAt = new Date();
  const approved = await tx.roomPrice.updateMany({
    where: { id: { in: proposals.map(row => row.id) }, status: 'PENDING' },
    data: { status: 'APPROVED', reviewedById: actor.id, reviewedAt },
  });
  if (approved.count !== entries.length) throw new ConflictException(ErrorCode.CONFLICT_STATE);
  if (compareDates(effectiveFrom, today) <= 0) {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "rooms" AS r SET "price" = v.price, "updated_at" = CURRENT_TIMESTAMP
      FROM (VALUES ${Prisma.join(entries.map(row => Prisma.sql`(${row.roomId}::integer, ${row.price}::integer)`))}) AS v(id, price)
      WHERE r.id = v.id
    `);
  }
  const date = formatDateOnly(effectiveFrom);
  await tx.auditLog.createMany({ data: proposals.flatMap(row => [
    { actorId: actor.id, action: 'price.propose', entity: 'room_price', entityId: row.id, ip: ip ?? null,
      after: { roomId: row.roomId, price: row.price, effectiveFrom: date, status: 'PENDING', reason: null } },
    { actorId: actor.id, action: 'price.approve', entity: 'room_price', entityId: row.id, ip: ip ?? null,
      before: { status: 'PENDING' }, after: { status: 'APPROVED', roomId: row.roomId, price: row.price, effectiveFrom: date } },
  ]) });
  return proposals.map(row => ({ roomId: row.roomId, roomPriceId: row.id, status: 'APPROVED' }));
}
