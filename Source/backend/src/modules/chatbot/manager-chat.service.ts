import { ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { MANAGER_CHAT_HISTORY_LIMIT, type ManagerChatHistoryQuery, type OpenManagerChatDto } from './dto/manager-chat.dto.js';
import { currentChatBuilding, type ChatContract } from './manager-chat-building.js';

const CHAT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // Asia/Ho_Chi_Minh has no DST.
const CHAT_SEND_WINDOW_MS = 60 * 60 * 1000;
const CHAT_SEND_LIMIT = 60;
const HANDOFF_MESSAGE = 'Đã chuyển từ trợ lý ảo';

const CONVERSATION_SELECT = {
  id: true,
  buildingId: true,
  createdAt: true,
  lastExchangeAt: true,
  tenantLastReadAt: true,
} satisfies Prisma.ChatConversationSelect;
type ConversationRow = Prisma.ChatConversationGetPayload<{ select: typeof CONVERSATION_SELECT }>;

const MESSAGE_SELECT = {
  id: true,
  kind: true,
  senderId: true,
  sender: { select: { fullName: true } },
  body: true,
  imageAssetId: true,
  createdAt: true,
} satisfies Prisma.ChatMessageSelect;

type MessageRow = Prisma.ChatMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

function messageView(row: MessageRow, viewerId: number) {
  return {
    id: row.id,
    kind: row.kind,
    mine: row.senderId === viewerId,
    senderName: row.sender?.fullName ?? null,
    body: row.body,
    hasImage: row.imageAssetId !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function tenantScope(tx: Prisma.TransactionClient, tenantId: number, lockedContracts?: ChatContract[]) {
  const [contracts, conversations] = await Promise.all([
    lockedContracts ?? tx.contract.findMany({
      where: { tenantId, status: { in: ['HOLD', 'ACTIVE', 'ENDED'] } },
      select: {
        id: true, buildingId: true, status: true, startDate: true, movedInAt: true, endedAt: true,
        room: { select: { code: true } },
      },
    }),
    tx.chatConversation.findMany({
      where: { tenantId },
      orderBy: { id: 'desc' },
      select: CONVERSATION_SELECT,
    }),
  ]);
  const { buildingId, transferredAt, contract } = currentChatBuilding(contracts, conversations[0]?.buildingId);
  const inBuilding = conversations.find(row => row.buildingId === buildingId);
  const retired = inBuilding != null && (
    (transferredAt !== undefined && inBuilding.createdAt.getTime() < transferredAt)
    || inBuilding.lastExchangeAt.getTime() < Date.now() - CHAT_RETENTION_MS
  );
  return { buildingId, contract, conversation: retired ? undefined : inBuilding, retired };
}

type TenantScope = Awaited<ReturnType<typeof tenantScope>>;

function requireConversation(scope: TenantScope, id: number) {
  if (scope.conversation?.id !== id) throw new NotFoundException();
  return scope.conversation;
}

async function lockTenantChatWrite(tx: Prisma.TransactionClient, tenantId: number) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('rooms.manager-chat'), ${tenantId}::integer)`;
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

async function chatBuilding(tx: Prisma.TransactionClient, id: number) {
  const building = await tx.building.findUnique({
    where: { id }, select: { name: true, manager: { select: { fullName: true, isActive: true } } },
  });
  if (!building) throw new NotFoundException();
  return building;
}

async function conversationView(
  tx: Prisma.TransactionClient, conversation: ConversationRow, tenantId: number,
  buildingName: string, contract?: ChatContract,
) {
  const unread = await tx.chatMessage.count({
    where: {
      conversationId: conversation.id, kind: 'TEXT', senderId: { not: tenantId },
      ...(conversation.tenantLastReadAt ? { createdAt: { gt: conversation.tenantLastReadAt } } : {}),
    },
  });
  return {
    id: conversation.id,
    buildingId: conversation.buildingId,
    buildingName,
    roomCode: contract?.room.code ?? null,
    lastExchangeAt: conversation.lastExchangeAt.toISOString(),
    purgeAt: new Date(conversation.lastExchangeAt.getTime() + CHAT_RETENTION_MS).toISOString(),
    unread,
  };
}

@Injectable()
export class ManagerChatService {
  constructor(private readonly db: PrismaService) {}

  tenantState(tenantId: number) {
    return this.db.$transaction(async tx => {
      const { buildingId, contract, conversation } = await tenantScope(tx, tenantId);
      if (buildingId === undefined || (!contract && !conversation)) {
        return { conversation: null, manager: null, canChat: false, purgeAt: null };
      }
      const building = await chatBuilding(tx, buildingId);
      const view = conversation ? await conversationView(tx, conversation, tenantId, building.name, contract) : null;
      const manager = building.manager?.isActive
        ? { name: building.manager.fullName, isBoss: false }
        : { name: 'Quản lý tòa nhà', isBoss: true };
      return { conversation: view, manager, canChat: contract !== undefined, purgeAt: view?.purgeAt ?? null };
    }, { isolationLevel: 'RepeatableRead' });
  }

  openTenantChat(tenantId: number, source: OpenManagerChatDto['source']) {
    return this.db.$transaction(async tx => {
      const contracts = await lockTenantChatWrite(tx, tenantId);
      const scope = await tenantScope(tx, tenantId, contracts);
      if (!scope.contract) throw new ForbiddenException();
      // The purge owns asset destruction and deletion before the unique tenant/building slot can be reused.
      if (scope.retired) throw new ConflictException();
      const { buildingId } = scope.contract;
      const now = new Date();
      const conversation = scope.conversation ?? await tx.chatConversation.create({
        data: { tenantId, buildingId, createdAt: now, lastExchangeAt: now },
        select: CONVERSATION_SELECT,
      });
      if (source === 'BOT_HANDOFF') {
        await tx.chatMessage.create({
          data: { conversationId: conversation.id, kind: 'SYSTEM', body: HANDOFF_MESSAGE, createdAt: now },
        });
      }
      const building = await chatBuilding(tx, buildingId);
      return { conversation: await conversationView(tx, conversation, tenantId, building.name, scope.contract) };
    });
  }

  sendTenantMessage(tenantId: number, conversationId: number, body: string) {
    return this.db.$transaction(async tx => {
      const contracts = await lockTenantChatWrite(tx, tenantId);
      const scope = await tenantScope(tx, tenantId, contracts);
      const conversation = requireConversation(scope, conversationId);
      if (!scope.contract) throw new ConflictException();

      const now = new Date();
      const recent = await tx.chatMessage.count({
        where: { senderId: tenantId, kind: 'TEXT', createdAt: { gt: new Date(now.getTime() - CHAT_SEND_WINDOW_MS) } },
      });
      if (recent >= CHAT_SEND_LIMIT) {
        throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
      }
      const createdAt = new Date(Math.max(now.getTime(), conversation.lastExchangeAt.getTime() + 1));
      const row = await tx.chatMessage.create({
        data: { conversationId, kind: 'TEXT', senderId: tenantId, body, createdAt },
        select: MESSAGE_SELECT,
      });
      await tx.chatConversation.update({
        where: { id: conversationId }, data: { lastExchangeAt: createdAt },
      });
      return { message: messageView(row, tenantId) };
    });
  }

  async tenantHistory(tenantId: number, conversationId: number, query: ManagerChatHistoryQuery) {
    return this.db.$transaction(async tx => {
      requireConversation(await tenantScope(tx, tenantId), conversationId);
      return this.historyPage(tx, tenantId, conversationId, query);
    }, { isolationLevel: 'RepeatableRead' });
  }

  private async historyPage(
    tx: Prisma.TransactionClient, tenantId: number, conversationId: number, query: ManagerChatHistoryQuery,
  ) {
    const limit = query.limit ?? MANAGER_CHAT_HISTORY_LIMIT;
    const conversation = await tx.chatConversation.findFirst({
      where: { id: conversationId, tenantId },
      select: {
        messages: {
          where: query.beforeId === undefined ? {} : { id: { lt: query.beforeId } },
          orderBy: { id: 'desc' },
          take: limit + 1,
          select: MESSAGE_SELECT,
        },
      },
    });
    if (!conversation) throw new NotFoundException();
    return {
      messages: conversation.messages.slice(0, limit).map(row => messageView(row, tenantId)),
      hasMore: conversation.messages.length > limit,
    };
  }

  async markTenantRead(tenantId: number, conversationId: number, upToId: number) {
    await this.db.$transaction(async tx => {
      const contracts = await lockTenantChatWrite(tx, tenantId);
      requireConversation(await tenantScope(tx, tenantId, contracts), conversationId);
      const message = await tx.chatMessage.findFirst({
        where: { id: upToId, conversationId, conversation: { tenantId } },
        select: { createdAt: true },
      });
      if (!message) throw new NotFoundException();

      // An older tab cannot move a newer read mark backwards.
      await tx.chatConversation.updateMany({
        where: {
          id: conversationId,
          tenantId,
          OR: [{ tenantLastReadAt: null }, { tenantLastReadAt: { lt: message.createdAt } }],
        },
        data: { tenantLastReadAt: message.createdAt },
      });
    });
    return { ok: true };
  }
}
