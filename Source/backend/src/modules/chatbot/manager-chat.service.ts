import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { pageParams, Paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { signChatPhoto, signedContractAssetUrl, verifyChatPhoto } from '../files/files.service.js';
import {
  MANAGER_CHAT_HISTORY_LIMIT, type ManagerChatHistoryQuery, type ManagerChatInboxQuery,
  type OpenManagerChatDto, type SendManagerChatDto,
} from './dto/manager-chat.dto.js';
import { lockChatAccount, lockTenantChatWrite } from './manager-chat-locks.js';
import type { ChatContract } from './manager-chat-building.js';
import { ManagerChatEvents, type ManagerChatMessageView } from './manager-chat.events.js';
import { ManagerChatNotices, notifyTenantOfReply } from './manager-chat-notices.js';
import { CHAT_SEND_WINDOW_MS, recentChatSends } from './manager-chat-quota.js';
import { CHAT_CONTRACTS_WHERE, CHAT_CONTRACT_SELECT, CHAT_RETENTION_MS, chatWithoutUploadKey, currentThread, type ManagerChatActor, staffChatWhere } from './manager-chat.visibility.js';
import { purgeTenantChats } from '../../jobs/chat-purge.job.js';

const CHAT_SEND_LIMIT = 60;
const CHAT_PHOTO_LIMIT = 20;
const NEW_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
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

function messageView(row: MessageRow, viewerId: number): ManagerChatMessageView {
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
      where: { tenantId, ...CHAT_CONTRACTS_WHERE },
      select: CHAT_CONTRACT_SELECT,
    }),
    tx.chatConversation.findMany({
      where: { tenantId },
      orderBy: { id: 'desc' },
      select: CONVERSATION_SELECT,
    }),
  ]);
  return currentThread(contracts, conversations);
}

type TenantScope = Awaited<ReturnType<typeof tenantScope>>;

function requireConversation(scope: TenantScope, id: number) {
  if (scope.conversation?.id !== id) throw new NotFoundException();
  return scope.conversation;
}

async function participantScope(
  tx: Prisma.TransactionClient, actor: ManagerChatActor, id: number, operation: 'read' | 'write' | 'send' = 'read',
) {
  const staff = actor.role !== 'TENANT';
  if (staff && operation !== 'read') await lockViewingMapping(tx);
  if (staff && operation === 'send') await lockChatAccount(tx, actor.id);
  const where = staff ? { id, ...staffChatWhere(actor) } : undefined;
  const pointer = where ? await tx.chatConversation.findFirst({ where, select: { tenantId: true } }) : null;
  if (staff && !pointer) throw new NotFoundException();
  const tenantId = pointer?.tenantId ?? actor.id;
  const locked = operation !== 'read' ? await lockTenantChatWrite(tx, tenantId) : undefined;
  const scope = await tenantScope(tx, tenantId, locked);
  return { tenantId, contract: scope.contract, conversation: requireConversation(scope, id) };
}

function invalidPhoto(message: string) {
  return new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { image: message } });
}

async function assertPhotoCapacity(tx: Prisma.TransactionClient, conversationId: number) {
  const count = await tx.chatMessage.count({ where: { conversationId, imageAssetId: { not: null } } });
  if (count >= CHAT_PHOTO_LIMIT) throw invalidPhoto('Mỗi hội thoại chỉ có tối đa 20 ảnh');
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
  if (conversation.buildingId === null) throw new NotFoundException();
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
  constructor(
    private readonly db: PrismaService,
    private readonly notices: ManagerChatNotices,
    private readonly events: ManagerChatEvents,
  ) {}

  async assertConversationAccess(actor: ManagerChatActor, id: number): Promise<void> {
    await this.db.$transaction(tx => participantScope(tx, actor, id), { isolationLevel: 'RepeatableRead' });
  }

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

  private tryOpen(tenantId: number, source: OpenManagerChatDto['source']) {
    return this.db.$transaction(async tx => {
      const contracts = await lockTenantChatWrite(tx, tenantId);
      const scope = await tenantScope(tx, tenantId, contracts);
      if (!scope.contract) throw new ForbiddenException();
      // The purge owns asset destruction and deletion before the unique tenant/building slot can be reused.
      if (scope.retired) return null;
      const { buildingId } = scope.contract;
      const now = new Date();
      const conversation = scope.conversation ?? await tx.chatConversation.create({
        data: { tenantId, buildingId, createdAt: now, lastExchangeAt: now },
        select: CONVERSATION_SELECT,
      });
      if (!scope.conversation) await tx.setting.create({ data: { key: chatWithoutUploadKey(conversation.id), value: true } });
      const handoff = source === 'BOT_HANDOFF'
        ? await tx.chatMessage.create({
          data: { conversationId: conversation.id, kind: 'SYSTEM', body: HANDOFF_MESSAGE, createdAt: now },
          select: MESSAGE_SELECT,
        })
        : null;
      const building = await chatBuilding(tx, buildingId);
      return {
        conversation: await conversationView(tx, conversation, tenantId, building.name, scope.contract),
        newlyOpened: !scope.conversation,
        handoff,
      };
    });
  }

  async openTenantChat(tenantId: number, source: OpenManagerChatDto['source']) {
    let result = await this.tryOpen(tenantId, source);
    if (!result && process.env.CHAT_PURGE_ENABLED === 'true') {
      await purgeTenantChats(this.db, tenantId);
      result = await this.tryOpen(tenantId, source);
    }
    if (!result) throw new ConflictException();
    const conversationId = result.conversation.id;
    if (result.handoff) {
      this.events.publish({ type: 'message', conversationId, senderId: null, message: messageView(result.handoff, tenantId) });
    } else if (result.newlyOpened) {
      this.events.publish({ type: 'conversation', conversationId });
    }
    if (result.newlyOpened) {
      await this.notices.emailResponsible(result.conversation.buildingId, result.conversation.id, 'open');
    }
    return { conversation: result.conversation };
  }

  async sendMessage(actor: AuthUser, conversationId: number, dto: SendManagerChatDto) {
    // Provider I/O stays outside the locks. Recheck scope and the photo cap in the write transaction.
    let imageAssetId: string | undefined;
    if (dto.image) {
      await this.db.$transaction(async tx => {
        const scope = await participantScope(tx, actor, conversationId);
        if (!scope.contract) throw new ConflictException();
        await assertPhotoCapacity(tx, conversationId);
      }, { isolationLevel: 'RepeatableRead' });
      imageAssetId = await verifyChatPhoto(conversationId, actor.id, dto.image);
    }
    const tenantSending = actor.role === 'TENANT';
    const result = await this.db.$transaction(async tx => {
      const { tenantId, contract, conversation } = await participantScope(tx, actor, conversationId, 'send');
      if (!contract) throw new ConflictException();
      if (imageAssetId) await assertPhotoCapacity(tx, conversationId);

      const now = new Date();
      const recent = await recentChatSends(tx, actor.id, new Date(now.getTime() - CHAT_SEND_WINDOW_MS));
      if (recent >= CHAT_SEND_LIMIT) {
        throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
      }
      const newSession = tenantSending && now.getTime() - conversation.lastExchangeAt.getTime() >= NEW_SESSION_MS;
      const createdAt = new Date(Math.max(now.getTime(), conversation.lastExchangeAt.getTime() + 1));
      const row = await tx.chatMessage.create({
        data: { conversationId, kind: 'TEXT', senderId: actor.id, body: dto.body, imageAssetId, createdAt },
        select: MESSAGE_SELECT,
      }).catch((error: unknown) => {
        if (isUniqueOn(error, 'chat_messages_image_asset_id_key', 'image_asset_id', 'imageAssetId')) {
          throw invalidPhoto('Ảnh này đã được dùng trong tin nhắn');
        }
        throw error;
      });
      await tx.chatConversation.update({
        where: { id: conversationId }, data: { lastExchangeAt: createdAt },
        select: { id: true },
      });
      if (!tenantSending) {
        const building = await chatBuilding(tx, conversation.buildingId);
        await notifyTenantOfReply(tx, tenantId, conversationId, building.name, createdAt);
      }
      return {
        message: messageView(row, actor.id),
        buildingId: conversation.buildingId,
        newSession,
      };
    });
    this.events.publish({ type: 'message', conversationId, senderId: actor.id, message: result.message });
    if (result.newSession) await this.notices.emailResponsible(result.buildingId, conversationId, String(result.message.id));
    return { message: result.message };
  }

  history(actor: AuthUser, conversationId: number, query: ManagerChatHistoryQuery) {
    return this.db.$transaction(async tx => {
      const { tenantId } = await participantScope(tx, actor, conversationId);
      return this.historyPage(tx, tenantId, actor.id, conversationId, query);
    }, { isolationLevel: 'RepeatableRead' });
  }

  private async historyPage(
    tx: Prisma.TransactionClient, tenantId: number, viewerId: number, conversationId: number, query: ManagerChatHistoryQuery,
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
      messages: conversation.messages.slice(0, limit).map(row => messageView(row, viewerId)),
      hasMore: conversation.messages.length > limit,
    };
  }

  async markRead(actor: AuthUser, conversationId: number, upToId: number) {
    const updated = await this.db.$transaction(async tx => {
      const { tenantId } = await participantScope(tx, actor, conversationId, 'write');
      const message = await tx.chatMessage.findFirst({
        where: { id: upToId, conversationId, conversation: { tenantId } },
        select: { createdAt: true },
      });
      if (!message) throw new NotFoundException();

      const field = actor.role === 'TENANT' ? 'tenantLastReadAt' : 'staffLastReadAt';
      return tx.chatConversation.updateMany({
        where: {
          id: conversationId,
          tenantId,
          OR: [{ [field]: null }, { [field]: { lt: message.createdAt } }],
        },
        data: { [field]: message.createdAt },
      });
    });
    if (updated.count > 0) {
      this.events.publish({ type: 'read', conversationId, upToId, by: actor.role === 'TENANT' ? 'TENANT' : 'STAFF' });
    }
    return { ok: true };
  }

  async signPhoto(actor: AuthUser, id: number) {
    await this.db.$transaction(async tx => {
      const scope = await participantScope(tx, actor, id);
      if (!scope.contract) throw new ConflictException();
      await assertPhotoCapacity(tx, id);
    }, { isolationLevel: 'RepeatableRead' });
    const signed = await signChatPhoto(id, actor.id);
    // A signed upload may arrive even if no message is ever sent. Commit this
    // fact before returning the signature, after rechecking access under lock.
    await this.db.$transaction(async tx => {
      const scope = await participantScope(tx, actor, id, 'write');
      if (!scope.contract) throw new ConflictException();
      await assertPhotoCapacity(tx, id);
      await tx.setting.deleteMany({ where: { key: chatWithoutUploadKey(id) } });
    });
    return signed;
  }

  photoUrl(actor: AuthUser, id: number, messageId: number) {
    return this.db.$transaction(async tx => {
      await participantScope(tx, actor, id);
      const image = await tx.chatMessage.findFirst({
        where: { id: messageId, conversationId: id }, select: { imageAssetId: true },
      });
      if (!image?.imageAssetId) throw new NotFoundException();
      return signedContractAssetUrl(image.imageAssetId);
    }, { isolationLevel: 'RepeatableRead' });
  }

  async staffConversationUpdate(actor: ManagerChatActor, id: number) {
    const response = await this.staffInbox(actor, { limit: 1 }, id);
    const row = response.data[0];
    if (!row) throw new NotFoundException();
    return row;
  }

  staffInbox(actor: ManagerChatActor, query: ManagerChatInboxQuery, conversationId?: number) {
    return this.db.$transaction(async tx => {
      const now = Date.now();
      const candidates = await tx.chatConversation.findMany({
        where: {
          ...staffChatWhere(actor), id: conversationId, buildingId: query.buildingId,
          lastExchangeAt: { gte: new Date(now - CHAT_RETENTION_MS) },
        },
        orderBy: [{ lastExchangeAt: 'desc' }, { id: 'desc' }],
        select: {
          ...CONVERSATION_SELECT,
          building: { select: { name: true } },
          tenant: { select: {
            fullName: true,
            contracts: { where: CHAT_CONTRACTS_WHERE, select: CHAT_CONTRACT_SELECT },
            chatConversations: { orderBy: { id: 'desc' }, select: CONVERSATION_SELECT },
          } },
        },
      });
      const visible = candidates.flatMap(row => {
        const { contract, conversation } = currentThread(row.tenant.contracts, row.tenant.chatConversations, now);
        return conversation?.id === row.id && row.building ? [{ row, contract, buildingName: row.building.name }] : [];
      });
      const { page, limit, skip, take } = pageParams(query);
      if (visible.length === 0) return new Paginated([], { page, limit, total: 0, unreadCount: 0 });

      const counts = await tx.$queryRaw<Array<{ id: number; count: number }>>`
        SELECT c.id, COUNT(*)::integer AS count
        FROM chat_conversations c
        JOIN chat_messages m ON m.conversation_id = c.id AND m.sender_id = c.tenant_id AND m.kind = 'TEXT'
        WHERE c.id IN (${Prisma.join(visible.map(({ row }) => row.id))})
          AND (c.staff_last_read_at IS NULL OR m.created_at > c.staff_last_read_at)
        GROUP BY c.id
      `;
      const unread = new Map(counts.map(item => [item.id, item.count]));
      const filtered = query.unread ? visible.filter(({ row }) => unread.has(row.id)) : visible;
      const requested = filtered.slice(skip, skip + take);
      const previews = requested.length === 0 ? [] : await tx.chatConversation.findMany({
        where: { id: { in: requested.map(({ row }) => row.id) } },
        select: { id: true, messages: { take: 1, orderBy: { id: 'desc' }, select: { body: true, imageAssetId: true } } },
      });
      const latest = new Map(previews.map(row => [row.id, row.messages[0]]));
      const data = requested.map(({ row, contract, buildingName }) => {
        const message = latest.get(row.id);
        return {
          id: row.id, buildingId: row.buildingId, buildingName,
          roomCode: contract?.room.code ?? null, tenantName: row.tenant.fullName,
          lastBody: message?.body ?? null, lastHasImage: Boolean(message?.imageAssetId),
          lastExchangeAt: row.lastExchangeAt.toISOString(),
          purgeAt: new Date(row.lastExchangeAt.getTime() + CHAT_RETENTION_MS).toISOString(),
          unread: unread.get(row.id) ?? 0, canChat: Boolean(contract),
        };
      });
      return new Paginated(data, { page, limit, total: filtered.length, unreadCount: unread.size });
    }, { isolationLevel: 'RepeatableRead' });
  }
}
