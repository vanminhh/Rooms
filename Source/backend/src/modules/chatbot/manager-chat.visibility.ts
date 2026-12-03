import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { currentChatBuilding, type ChatContract } from './manager-chat-building.js';
import { lockTenantChatWrite } from './manager-chat-locks.js';

export type ManagerChatActor = Pick<AuthUser, 'id' | 'role'>;
export const isChatStaff = (actor: ManagerChatActor) => actor.role === 'BOSS' || actor.role === 'MANAGER';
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

interface ThreadRow {
  id: number;
  buildingId: number | null;
  archivedAt?: Date | null;
  createdAt: Date;
  lastExchangeAt: Date;
}

// CHAT-50 (owner revision 03/12/2026): with a qualifying contract new messages go to the
// building thread, and a live Boss thread takes that place (handoff). Without one they go
// to the account's Boss thread. `visible` adds the read-only threads staff may still open;
// rows outside it are due for the purge (CHAT-56). `rows` are ordered newest id first.
export function currentThread<Row extends ThreadRow>(
  contracts: readonly ChatContract[], rows: readonly Row[], now = Date.now(),
) {
  const live = (row: Row) => row.lastExchangeAt.getTime() >= now - CHAT_RETENTION_MS;
  const lastBuilding = rows.find(row => row.buildingId !== null && !row.archivedAt)?.buildingId;
  const { buildingId, transferredAt, contract } = currentChatBuilding(contracts, lastBuilding ?? undefined);
  const atBuilding = rows.filter(row => row.buildingId !== null && row.buildingId === buildingId && live(row)
    && !(transferredAt !== undefined && row.createdAt.getTime() < transferredAt));
  const building = atBuilding.find(row => !row.archivedAt);
  const boss = rows.find(row => row.buildingId === null && live(row));
  const conversation = contract ? boss ?? building : boss;
  // A dead row still holds the unique slot the new thread needs until the purge deletes it.
  const retired = !conversation && rows.some(row => !row.archivedAt
    && row.buildingId === (contract ? buildingId : null));
  const visible = [...new Set([conversation, building, ...atBuilding].filter(row => row !== undefined))];
  return { buildingId, contract, conversation, visible, retired, handoff: Boolean(contract && boss) };
}

export const CONVERSATION_SELECT = {
  id: true,
  buildingId: true,
  archivedAt: true,
  createdAt: true,
  lastExchangeAt: true,
  tenantLastReadAt: true,
} satisfies Prisma.ChatConversationSelect;

export async function tenantScope(tx: Prisma.TransactionClient, tenantId: number, lockedContracts?: ChatContract[], now = Date.now()) {
  const [contracts, conversations] = await Promise.all([
    lockedContracts ?? tx.contract.findMany({
      where: { tenantId, ...CHAT_CONTRACTS_WHERE },
      select: CHAT_CONTRACT_SELECT,
    }),
    tx.chatConversation.findMany({
      where: { tenantId },
      orderBy: { id: 'desc' },
      select: CONVERSATION_SELECT,
    }),
  ]);
  return currentThread(contracts, conversations, now);
}

// CHAT-50: on renting, the live Boss thread becomes the building thread under the tenant
// lock. Its id, messages, photos and last exchange stay; createdAt marks the handoff so a
// later transfer check does not treat it as an old-building thread. A thread already at
// that building is archived first so neither history is overwritten. The staff read mark
// is cleared so Boss's earlier read does not hide the messages from the manager.
export async function syncTenantChat(tx: Prisma.TransactionClient, tenantId: number) {
  const contracts = await lockTenantChatWrite(tx, tenantId);
  const scope = await tenantScope(tx, tenantId, contracts);
  if (!scope.handoff || !scope.conversation || scope.buildingId === undefined) return scope;
  const now = new Date();
  await tx.chatConversation.updateMany({
    where: { tenantId, buildingId: scope.buildingId, archivedAt: null }, data: { archivedAt: now },
  });
  await tx.chatConversation.update({
    where: { id: scope.conversation.id },
    data: { buildingId: scope.buildingId, createdAt: now, staffLastReadAt: null },
    select: { id: true },
  });
  return tenantScope(tx, tenantId, contracts);
}
