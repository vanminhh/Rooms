import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { lockTenantChatWrite } from '../modules/chatbot/manager-chat-locks.js';
import { CHAT_QUOTA_PREFIX, CHAT_SEND_WINDOW_MS, preserveChatSends } from '../modules/chatbot/manager-chat-quota.js';
import { chatWithoutUploadKey, currentThread, syncTenantChat } from '../modules/chatbot/manager-chat.visibility.js';
import { destroyAuthenticatedAsset, listChatPhotoAssets } from '../modules/files/files.service.js';

const logger = new Logger('ChatPurgeJob');
const PHOTO_RECHECK = 'chat-photo-recheck:';
// Re-inventory after outstanding signed uploads have expired, including uploads in flight.
const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;

async function retiredThreads(tx: Prisma.TransactionClient, tenantId: number, now: Date) {
  const contracts = await lockTenantChatWrite(tx, tenantId);
  const rows = await tx.chatConversation.findMany({
    where: { tenantId }, orderBy: { id: 'desc' },
    select: { id: true, buildingId: true, archivedAt: true, createdAt: true, lastExchangeAt: true },
  });
  // CHAT-56: expired threads, archived ones included, and threads left behind by a transfer.
  const { visible } = currentThread(contracts, rows, now.getTime());
  return rows.filter(row => !visible.some(item => item.id === row.id));
}

async function destroyPhotos(id: number, stored: readonly string[]) {
  const ids = new Set([...stored, ...await listChatPhotoAssets(id)]);
  for (const assetId of ids) await destroyAuthenticatedAsset(assetId);
}

export async function purgeTenantChats(db: PrismaService, tenantId: number, now = new Date()) {
  const candidates = await db.$transaction(tx => retiredThreads(tx, tenantId, now));
  for (const { id } of candidates) {
    try {
      const photos = await db.chatMessage.findMany({
        where: { conversationId: id, imageAssetId: { not: null } }, select: { imageAssetId: true },
      });
      const noUpload = await db.setting.findUnique({ where: { key: chatWithoutUploadKey(id) }, select: { value: true } });
      // Older conversations predate signature tracking and need full inventory.
      const mayHaveUploads = photos.length > 0 || noUpload?.value !== true;
      if (mayHaveUploads) await destroyPhotos(id, photos.flatMap(row => row.imageAssetId ? [row.imageAssetId] : []));
      await db.$transaction(async tx => {
        const stillDue = await retiredThreads(tx, tenantId, now);
        if (!stillDue.some(row => row.id === id)) return;
        await preserveChatSends(tx, id, new Date(now.getTime() - CHAT_SEND_WINDOW_MS));
        if (mayHaveUploads) await tx.setting.create({ data: { key: PHOTO_RECHECK + id, value: id } });
        await tx.setting.deleteMany({ where: { key: chatWithoutUploadKey(id) } });
        await tx.chatConversation.delete({ where: { id } });
      });
    } catch {
      logger.warn(`Chat cleanup pending for conversation ${id}`);
    }
  }
}

// Called only after a successful lifecycle transaction. Provider outages cannot fail a contract write.
// CHAT-50: hand a Boss thread to the building now so its manager sees it before the next message.
export function afterChatTenancyChange(db: PrismaService, tenantId: number) {
  if (process.env.NODE_ENV === 'test') return;
  void db.$transaction(tx => syncTenantChat(tx, tenantId))
    .then(() => process.env.CHAT_PURGE_ENABLED === 'true' ? purgeTenantChats(db, tenantId) : undefined)
    .catch(() => logger.warn('Chat handoff or transfer cleanup pending'));
}

@Injectable()
export class ChatPurgeJob implements OnApplicationBootstrap {
  constructor(private readonly db: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'test') void this.scheduled();
  }

  @Cron('30 3 * * *', { name: 'chat-purge', timeZone: 'Asia/Ho_Chi_Minh' })
  async scheduled() {
    if (process.env.CHAT_PURGE_ENABLED !== 'true') return;
    try { await this.run(); }
    catch { logger.warn('Chat cleanup pending for the next run'); }
  }

  async run(now = new Date()) {
    let lastTenant = 0;
    for (;;) {
      const tenants = await this.db.chatConversation.groupBy({
        by: ['tenantId'], where: { tenantId: { gt: lastTenant } }, orderBy: { tenantId: 'asc' }, take: PAGE_SIZE,
      });
      for (const { tenantId } of tenants) {
        try { await purgeTenantChats(this.db, tenantId, now); }
        catch { logger.warn('Chat cleanup pending for a tenant'); }
        lastTenant = tenantId;
      }
      if (tenants.length < PAGE_SIZE) break;
    }
    const due = await this.db.setting.findMany({
      where: { key: { startsWith: PHOTO_RECHECK }, updatedAt: { lte: new Date(now.getTime() - RECHECK_AFTER_MS) } },
      select: { key: true, value: true },
    });
    for (const { key, value } of due) {
      if (typeof value !== 'number' || key !== PHOTO_RECHECK + value) continue;
      try {
        await destroyPhotos(value, []);
        await this.db.setting.deleteMany({ where: { key } });
      } catch { logger.warn(`Chat photo recheck pending for conversation ${value}`); }
    }
    await this.db.setting.deleteMany({
      where: { key: { startsWith: CHAT_QUOTA_PREFIX }, updatedAt: { lt: new Date(now.getTime() - RECHECK_AFTER_MS) } },
    });
  }
}
