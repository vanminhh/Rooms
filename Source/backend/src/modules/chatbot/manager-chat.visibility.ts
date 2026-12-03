import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { currentChatBuilding, type ChatContract } from './manager-chat-building.js';

export type ManagerChatActor = Pick<AuthUser, 'id' | 'role'>;
export const CHAT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // Asia/Ho_Chi_Minh has no DST.
export const chatWithoutUploadKey = (id: number) => `chat-no-upload:${id}`;
export const CHAT_CONTRACTS_WHERE = { status: { in: ['HOLD', 'ACTIVE', 'ENDED'] } } satisfies Prisma.ContractWhereInput;
export const CHAT_CONTRACT_SELECT = {
  id: true, buildingId: true, status: true, startDate: true, movedInAt: true, endedAt: true,
  room: { select: { code: true } },
} satisfies Prisma.ContractSelect;

export function staffChatWhere(actor: ManagerChatActor): Prisma.ChatConversationWhereInput {
  if (actor.role === 'BOSS') return {};
  if (actor.role !== 'MANAGER') throw new NotFoundException();
  return {
    OR: [
      { building: { manager: { id: actor.id, role: 'MANAGER', isActive: true } } },
      { messages: { some: { senderId: actor.id, kind: 'TEXT', sender: { role: 'MANAGER', isActive: true } } } },
    ],
  };
}

export function currentThread<Row extends { buildingId: number | null; createdAt: Date; lastExchangeAt: Date }>(
  contracts: readonly ChatContract[], rows: readonly Row[], now = Date.now(),
) {
  const lastBuilding = rows.find(row => row.buildingId !== null)?.buildingId;
  const { buildingId, transferredAt, contract } = currentChatBuilding(contracts, lastBuilding ?? undefined);
  const candidate = rows.find((row): row is Row & { buildingId: number } =>
    row.buildingId !== null && row.buildingId === buildingId);
  const retired = candidate != null && (
    (transferredAt !== undefined && candidate.createdAt.getTime() < transferredAt)
    || candidate.lastExchangeAt.getTime() < now - CHAT_RETENTION_MS
  );
  return { buildingId, contract, conversation: retired ? undefined : candidate, retired };
}
