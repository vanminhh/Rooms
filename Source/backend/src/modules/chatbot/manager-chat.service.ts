import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatDateOnly } from '../../common/date/today.js';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { pageParams, Paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { allowedBuildingIds } from '../../common/scope/scope.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { signChatPhoto, signedContractAssetUrl, verifyChatPhoto } from '../files/files.service.js';
import {
  MANAGER_CHAT_HISTORY_LIMIT, type ManagerChatHistoryQuery, type ManagerChatInboxQuery,
  type OpenManagerChatDto, type SendManagerChatDto,
} from './dto/manager-chat.dto.js';
import { lockChatAccount } from './manager-chat-locks.js';
import type { ChatContract } from './manager-chat-building.js';
import { ManagerChatEvents, type ManagerChatMessageView } from './manager-chat.events.js';
import { ManagerChatNotices, notifyTenantOfReply } from './manager-chat-notices.js';
import { CHAT_SEND_WINDOW_MS, recentChatSends } from './manager-chat-quota.js';
import {
  CHAT_CONTRACTS_WHERE, CHAT_CONTRACT_SELECT, CHAT_RETENTION_MS, CONVERSATION_SELECT, chatWithoutUploadKey, currentThread,
  isChatStaff, type ManagerChatActor, staffChatWhere, syncTenantChat, tenantScope,
} from './manager-chat.visibility.js';
import { purgeTenantChats } from '../../jobs/chat-purge.job.js';

const CHAT_SEND_LIMIT = 60;
const CHAT_PHOTO_LIMIT = 20;
const NEW_SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const HANDOFF_MESSAGE = 'Đã chuyển từ trợ lý ảo';

type ConversationRow = Prisma.ChatConversationGetPayload<{ select: typeof CONVERSATION_SELECT }>;

const MESSAGE_SELECT = {
  replyTo: { select: { id: true, sender: { select: { fullName: true } }, body: true } },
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
  const source = row.replyTo;
  return {
    ...(source && { quote: {
      messageId: source.id,
      author: source.sender?.fullName ?? null,
      excerpt: source.body === null ? null : Array.from(source.body).slice(0, 160).join(''),
    } }),
    id: row.id,
    kind: row.kind,
    mine: row.senderId === viewerId,
    senderName: row.sender?.fullName ?? null,
    body: row.body,
    hasImage: row.imageAssetId !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

type TenantScope = Awaited<ReturnType<typeof tenantScope>>;

// SCOPE-03 / CHAT-53: the tenant sees only the thread new messages go to; staff may also
// open the read-only threads still retained at the tenant's building.
function requireConversation(scope: TenantScope, id: number, staff: boolean) {
  const conversation = staff ? scope.visible.find(row => row.id === id) : scope.conversation;
  if (conversation?.id !== id) throw new NotFoundException();
  return conversation;
}

async function participantScope(
  tx: Prisma.TransactionClient, actor: ManagerChatActor, id: number, operation: 'read' | 'write' | 'send' = 'read',
) {
  const staff = isChatStaff(actor);
  if (staff && operation !== 'read') await lockViewingMapping(tx);
  if (staff && operation === 'send') await lockChatAccount(tx, actor.id);
  const where = staff ? { id, ...staffChatWhere(actor) } : undefined;
  const pointer = where ? await tx.chatConversation.findFirst({ where, select: { tenantId: true } }) : null;
  if (staff && !pointer) throw new NotFoundException();
  const tenantId = pointer?.tenantId ?? actor.id;
  const scope = operation !== 'read' ? await syncTenantChat(tx, tenantId) : await tenantScope(tx, tenantId);
  const conversation = requireConversation(scope, id, staff);
  return { tenantId, contract: scope.contract, conversation, writable: scope.conversation?.id === id };
}

// A-40: a building has at most one manager (buildings.manager_id, a MANAGER account by DB trigger);
// a locked account can no longer read, so the building counts as having none.
async function hasOwnManager(tx: Prisma.TransactionClient, buildingId: number | null): Promise<boolean> {
  if (buildingId === null) return false;
  const building = await tx.building.findUnique({ where: { id: buildingId }, select: { manager: { select: { isActive: true } } } });
  return building?.manager?.isActive === true;
}

function invalidPhoto(message: string) {
  return new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { image: message } });
}

async function assertPhotoCapacity(tx: Prisma.TransactionClient, conversationId: number) {
  const count = await tx.chatMessage.count({ where: { conversationId, imageAssetId: { not: null } } });
  if (count >= CHAT_PHOTO_LIMIT) throw invalidPhoto('Mỗi hội thoại chỉ có tối đa 20 ảnh');
}

// A null building is the account's private Boss thread (CHAT-50).
async function chatBuilding(tx: Prisma.TransactionClient, id: number | null | undefined) {
  if (id == null) return null;
  const building = await tx.building.findUnique({
    where: { id }, select: { name: true, manager: { select: { fullName: true, isActive: true } } },
  });
  if (!building) throw new NotFoundException();
  return { id, ...building };
}
type ChatBuilding = Awaited<ReturnType<typeof chatBuilding>>;

async function conversationView(
  tx: Prisma.TransactionClient, conversation: ConversationRow, tenantId: number,
  building: ChatBuilding, contract?: ChatContract,
) {
  const unread = await tx.chatMessage.count({
    where: {
      conversationId: conversation.id, kind: 'TEXT', senderId: { not: tenantId },
      ...(conversation.tenantLastReadAt ? { createdAt: { gt: conversation.tenantLastReadAt } } : {}),
    },
  });
  return {
    id: conversation.id,
    buildingId: building?.id ?? null,
    buildingName: building?.name ?? null,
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
      // CHAT-50: every signed-in customer can write; without a qualifying contract to Boss.
      const { buildingId, contract, conversation } = await tenantScope(tx, tenantId);
      const building = await chatBuilding(tx, contract ? buildingId : null);
      const view = conversation ? await conversationView(tx, conversation, tenantId, building, contract) : null;
      const manager = building?.manager?.isActive
        ? { name: building.manager.fullName, isBoss: false }
        : { name: 'Quản lý tòa nhà', isBoss: true };
      return { conversation: view, manager, canChat: true, purgeAt: view?.purgeAt ?? null };
    }, { isolationLevel: 'RepeatableRead' });
  }

  private tryOpen(tenantId: number, source: OpenManagerChatDto['source']) {
    return this.db.$transaction(async tx => {
      const scope = await syncTenantChat(tx, tenantId);
      // The purge owns asset destruction and deletion before the unique tenant/building slot can be reused.
      if (scope.retired) return null;
      const buildingId = scope.contract ? scope.contract.buildingId : null;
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
        conversation: await conversationView(tx, conversation, tenantId, building, scope.contract),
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
        if (!scope.writable) throw new ConflictException();
        await assertPhotoCapacity(tx, conversationId);
      }, { isolationLevel: 'RepeatableRead' });
      imageAssetId = await verifyChatPhoto(conversationId, actor.id, dto.image);
    }
    const tenantSending = !isChatStaff(actor);
    const result = await this.db.$transaction(async tx => {
      const { tenantId, writable, conversation } = await participantScope(tx, actor, conversationId, 'send');
      if (!writable) throw new ConflictException();
      if (imageAssetId) await assertPhotoCapacity(tx, conversationId);
      if (dto.replyToMessageId !== undefined) {
        const source = await tx.chatMessage.findFirst({
          where: { conversationId, id: dto.replyToMessageId }, select: { id: true },
        });
        if (!source) throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED, fields: { replyToMessageId: 'Mã không hợp lệ' },
        });
      }

      const now = new Date();
      const recent = await recentChatSends(tx, actor.id, new Date(now.getTime() - CHAT_SEND_WINDOW_MS));
      if (recent >= CHAT_SEND_LIMIT) {
        throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
      }
      const newSession = tenantSending && now.getTime() - conversation.lastExchangeAt.getTime() >= NEW_SESSION_MS;
      const createdAt = new Date(Math.max(now.getTime(), conversation.lastExchangeAt.getTime() + 1));
      const row = await tx.chatMessage.create({
        data: { conversationId, kind: 'TEXT', senderId: actor.id, body: dto.body, imageAssetId, createdAt,
          replyToMessageId: dto.replyToMessageId },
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
        await notifyTenantOfReply(tx, tenantId, conversationId, building?.name ?? null, createdAt);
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
      const { tenantId, conversation } = await participantScope(tx, actor, conversationId, 'write');
      const message = await tx.chatMessage.findFirst({
        where: { id: upToId, conversationId, conversation: { tenantId } },
        select: { createdAt: true },
      });
      if (!message) throw new NotFoundException();

      // A-40 (owner 20/12/2026): the staff mark belongs to the building's manager. The Boss reads over their
      // shoulder, so his read only counts where no active manager can read it (no building, or none assigned).
      const field = isChatStaff(actor) ? 'staffLastReadAt' : 'tenantLastReadAt';
      if (field === 'staffLastReadAt' && actor.role === 'BOSS' && await hasOwnManager(tx, conversation.buildingId)) {
        return { count: 0 };
      }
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
      this.events.publish({ type: 'read', conversationId, upToId, by: isChatStaff(actor) ? 'STAFF' : 'TENANT' });
    }
    return { ok: true };
  }

  async signPhoto(actor: AuthUser, id: number) {
    await this.db.$transaction(async tx => {
      const scope = await participantScope(tx, actor, id);
      if (!scope.writable) throw new ConflictException();
      await assertPhotoCapacity(tx, id);
    }, { isolationLevel: 'RepeatableRead' });
    const signed = await signChatPhoto(id, actor.id);
    // A signed upload may arrive even if no message is ever sent. Commit this
    // fact before returning the signature, after rechecking access under lock.
    await this.db.$transaction(async tx => {
      const scope = await participantScope(tx, actor, id, 'write');
      if (!scope.writable) throw new ConflictException();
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
            contracts: { where: CHAT_CONTRACTS_WHERE, select: { ...CHAT_CONTRACT_SELECT, roomId: true, termMonths: true, endDate: true } },
            chatConversations: { orderBy: { id: 'desc' }, select: CONVERSATION_SELECT },
          } },
        },
      });
      const visible = candidates.flatMap(row => {
        const scope = currentThread(row.tenant.contracts, row.tenant.chatConversations, now);
        if (!scope.visible.some(item => item.id === row.id)) return [];
        const writable = scope.conversation?.id === row.id;
        return [{ row, writable, contract: writable ? scope.contract : undefined, buildingName: row.building?.name ?? null }];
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
      // A former manager may read the chat, but rental records follow the current building assignment.
      const buildingIds = await allowedBuildingIds(tx, actor);
      const data = requested.map(({ row, writable, contract, buildingName }) => {
        const message = latest.get(row.id);
        const lease = contract && contract.buildingId === row.buildingId && (buildingIds === null || buildingIds.includes(contract.buildingId))
          ? row.tenant.contracts.find(item => item.id === contract.id) : undefined;
        return {
          id: row.id, buildingId: row.buildingId, buildingName,
          roomCode: contract?.room.code ?? null, tenantName: row.tenant.fullName,
          contract: lease && (lease.status === 'ACTIVE' || lease.status === 'HOLD') ? {
            id: lease.id, roomId: lease.roomId, status: lease.status, termMonths: lease.termMonths, endDate: formatDateOnly(lease.endDate),
          } : null,
          lastBody: message?.body ?? null, lastHasImage: Boolean(message?.imageAssetId),
          lastExchangeAt: row.lastExchangeAt.toISOString(),
          purgeAt: new Date(row.lastExchangeAt.getTime() + CHAT_RETENTION_MS).toISOString(),
          unread: unread.get(row.id) ?? 0, canChat: writable,
        };
      });
      return new Paginated(data, { page, limit, total: filtered.length, unreadCount: unread.size });
    }, { isolationLevel: 'RepeatableRead' });
  }
}
