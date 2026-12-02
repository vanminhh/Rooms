import type { Prisma } from '@prisma/client';
import type { ChatContract } from './manager-chat-building.js';

export async function lockChatAccount(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('rooms.manager-chat'), ${id}::integer)`;
}

export async function lockTenantChatWrite(tx: Prisma.TransactionClient, tenantId: number) {
  await lockChatAccount(tx, tenantId);
  // Read the routing inputs under the same row locks used by contract lifecycle writes.
  // A concurrently inserted HOLD is only considered by the next routing check.
  return tx.$queryRaw<ChatContract[]>`
    SELECT c.id, c.building_id AS "buildingId", c.status, c.start_date AS "startDate",
           c.moved_in_at AS "movedInAt", c.ended_at AS "endedAt", json_build_object('code', r.code) AS room
    FROM contracts c
    JOIN rooms r ON r.id = c.room_id
    WHERE c.tenant_id = ${tenantId} AND c.status IN ('HOLD', 'ACTIVE', 'ENDED')
    ORDER BY c.id
    FOR SHARE OF c
  `;
}
