import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { addDays, hanoiMidnight, todayHanoi } from '../../common/date/today.js';
import { deletedBuildingCodeKey, deletedInquiryKey } from '../../common/building-deletion/markers.js';
import { preserveDeletedViewingCount } from '../../common/viewings/deleted-viewing-quota.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { lockChatAccount } from '../chatbot/manager-chat-locks.js';
import { CHAT_SEND_WINDOW_MS, preserveChatSends } from '../chatbot/manager-chat-quota.js';
import { chatWithoutUploadKey } from '../chatbot/manager-chat.visibility.js';
import { txTimeoutMs } from '../../common/prisma/tx-timeout.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';

export const BUILDING_CLEANUP_PREFIX = 'building-cleanup:';

/** Stored in the existing private settings table; never returned by the settings API. */
export type BuildingCleanup = {
  version: 1;
  buildingId: number;
  code: string;
  buildingPhoto: string | null;
  roomPhotos: string[];
  rooms: number[];
  meterRooms: number[];
  chatPhotos: string[];
  conversations: number[];
  meterPhotos: { roomId: number; url: string }[];
  meterAssets: { assetId: string; publicId: string }[];
  recheckAfter: string;
};

function isInquiryTask(payload: Prisma.JsonValue | null): boolean {
  return !!payload && typeof payload === 'object' && !Array.isArray(payload)
    && typeof payload.inquiryId === 'number';
}

/** Identify inquiry work separately from building-only work, including cross-building handoffs. */
export async function classifyBuildingTasks(tx: Prisma.TransactionClient, id: number, inquiries: { id: number; taskId: number | null }[]) {
  const inquiryTaskIds = inquiries.flatMap(inquiry => inquiry.taskId === null ? [] : [inquiry.taskId]);
  const tasks = await tx.task.findMany({ where: { OR: [{ buildingId: id }, { id: { in: inquiryTaskIds } }] },
    select: { id: true, buildingId: true, publicInquiry: { select: { id: true } }, sourceMessage: { select: { payload: true } } } });
  const sourceInquiryId = (task: typeof tasks[number]): number | null => {
    const payload = task.sourceMessage?.payload ?? null;
    return isInquiryTask(payload) ? (payload as { inquiryId: number }).inquiryId : null;
  };
  const sourceIds = tasks.flatMap(task => sourceInquiryId(task) === null ? [] : [sourceInquiryId(task)!]);
  const liveSources = sourceIds.length ? await tx.publicInquiry.findMany({ where: { id: { in: sourceIds } }, select: { id: true } }) : [];
  const liveIds = new Set(liveSources.map(inquiry => inquiry.id));
  const deletedIds = new Set(inquiries.map(inquiry => inquiry.id));
  const retained = tasks.filter(task => inquiryTaskIds.includes(task.id) || task.publicInquiry !== null || sourceInquiryId(task) !== null);
  const stop = retained.filter(task => {
    const sourceId = sourceInquiryId(task);
    return inquiryTaskIds.includes(task.id) || (task.publicInquiry !== null && deletedIds.has(task.publicInquiry.id)) ||
      (sourceId !== null && (deletedIds.has(sourceId) || !liveIds.has(sourceId)));
  });
  const retainedIds = retained.map(task => task.id);
  const stopIds = stop.map(task => task.id);
  return { retainedIds, stopIds,
    privateTasks: tasks.filter(task => task.buildingId === id && !retainedIds.includes(task.id)).length,
    survivingTasksToDetach: retained.filter(task => task.buildingId === id && !stopIds.includes(task.id)).length };
}

/**
 * D-71: permanently delete only a building with no contract in any status.
 * Every write, retention marker and cleanup job is committed atomically. No
 * Cloudinary call is made here; the worker processes the persisted queue later.
 */
export async function deleteBuildingWithoutContracts(db: PrismaService, actor: AuthUser, id: number, ip?: string) {
  if (actor.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
  try {
    return await db.$transaction(async tx => {
      // Contract, viewing, inquiry, and staff task writers use this lock first.
      await lockViewingMapping(tx, true);
      await tx.$queryRaw`SELECT id FROM buildings WHERE id = ${id} FOR UPDATE`;
      const building = await tx.building.findUnique({ where: { id }, select: {
        id: true, code: true, name: true, photoAssetId: true,
      } });
      if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
      await tx.$queryRaw`SELECT id FROM rooms WHERE building_id = ${id} ORDER BY id FOR UPDATE`;
      if (await tx.contract.count({ where: { buildingId: id } })) {
        throw new ConflictException({ code: ErrorCode.CONFLICT_STATE, fields: {
          building: 'Tòa đã có hợp đồng; chỉ có thể lưu trữ.',
        } });
      }
      // A malformed cross-building link must not detach a different contract's history.
      if (await tx.viewing.count({ where: { room: { buildingId: id }, OR: [
        { contractId: { not: null } }, { depositCancelledByContractId: { not: null } },
      ] } })) {
        throw new ConflictException({ code: ErrorCode.CONFLICT_STATE, fields: { building: 'Có lịch xem liên quan đến hợp đồng; không thể xóa.' } });
      }

      const [rooms, inquiries, chats, readings] = await Promise.all([
        tx.room.findMany({ where: { buildingId: id }, select: { id: true, images: { select: { assetId: true } } } }),
        tx.publicInquiry.findMany({ where: { buildingId: id }, select: { id: true, submissionKey: true, taskId: true } }),
        tx.chatConversation.findMany({ where: { buildingId: id }, select: { id: true, tenantId: true,
          messages: { where: { imageAssetId: { not: null } }, select: { imageAssetId: true } } }, orderBy: { tenantId: 'asc' } }),
        tx.meterReading.findMany({ where: { room: { buildingId: id } }, select: { roomId: true, photoUrl: true, invoiceId: true, contractId: true } }),
      ]);
      // Never delete readings linked to financial/tenancy history outside the permitted scope.
      if (readings.some(reading => reading.invoiceId !== null || reading.contractId !== null)) {
        throw new ConflictException({ code: ErrorCode.CONFLICT_STATE, fields: { building: 'Có chỉ số liên quan đến hợp đồng hoặc hóa đơn; không thể xóa.' } });
      }
      const roomIds = rooms.map(room => room.id);
      const { retainedIds, stopIds } = await classifyBuildingTasks(tx, id, inquiries);
      if (retainedIds.length) {
        if (stopIds.length) await tx.task.updateMany({ where: { id: { in: stopIds } }, data: { isActive: false } });
        await tx.task.updateMany({ where: { id: { in: retainedIds }, buildingId: id }, data: { buildingId: null } });
      }

      const now = new Date();
      const day = todayHanoi(now);
      const quota = await tx.viewing.groupBy({ by: ['userId'], where: {
        room: { buildingId: id }, source: 'WEB', userId: { not: null },
        createdAt: { gte: hanoiMidnight(day), lt: hanoiMidnight(addDays(day, 1)) },
      }, _count: { _all: true } });
      for (const item of quota) if (item.userId !== null) await preserveDeletedViewingCount(tx, item.userId, day, item._count._all);

      // Mapping is exclusive; lock each chat account before carrying its send quota.
      for (const tenantId of [...new Set(chats.map(chat => chat.tenantId))].sort((a, b) => a - b)) await lockChatAccount(tx, tenantId);
      for (const chat of chats) await preserveChatSends(tx, chat.id, new Date(now.getTime() - CHAT_SEND_WINDOW_MS));

      const cleanup: BuildingCleanup = {
        version: 1, buildingId: id, code: building.code, buildingPhoto: building.photoAssetId,
        roomPhotos: rooms.flatMap(room => room.images.map(image => image.assetId)),
        rooms: roomIds,
        meterRooms: [...roomIds],
        chatPhotos: chats.flatMap(chat => chat.messages.flatMap(message => message.imageAssetId ? [message.imageAssetId] : [])),
        conversations: chats.map(chat => chat.id),
        meterPhotos: readings.flatMap(reading => reading.photoUrl ? [{ roomId: reading.roomId, url: reading.photoUrl }] : []),
        meterAssets: [],
        recheckAfter: new Date(now.getTime() + 24 * 60 * 60 * 1_000).toISOString(),
      };
      await tx.setting.upsert({ where: { key: BUILDING_CLEANUP_PREFIX + id },
        create: { key: BUILDING_CLEANUP_PREFIX + id, value: cleanup }, update: { value: cleanup } });
      await tx.setting.upsert({ where: { key: deletedBuildingCodeKey(building.code) },
        create: { key: deletedBuildingCodeKey(building.code), value: true }, update: { value: true } });
      if (inquiries.length) await tx.setting.createMany({ data: inquiries.map(inquiry => ({
        key: deletedInquiryKey(inquiry.submissionKey), value: true,
      })), skipDuplicates: true });

      await tx.viewing.deleteMany({ where: { room: { buildingId: id } } });
      await tx.publicInquiry.deleteMany({ where: { buildingId: id } });
      await tx.meterReading.deleteMany({ where: { roomId: { in: roomIds } } });
      await tx.announcement.deleteMany({ where: { buildingId: id } });
      if (chats.length) {
        await tx.notification.deleteMany({ where: { kind: 'CHAT_MESSAGE', link: { in: chats.flatMap(chat => [
          `/thue?chat=${chat.id}`, `/tro-chuyen?kenh=quan-ly&c=${chat.id}`,
        ]) } } });
        await tx.setting.deleteMany({ where: { key: { in: chats.map(chat => chatWithoutUploadKey(chat.id)) } } });
      }
      await tx.chatConversation.deleteMany({ where: { buildingId: id } });
      await tx.task.deleteMany({ where: { buildingId: id, id: { notIn: retainedIds } } });
      await tx.roomPrice.deleteMany({ where: { roomId: { in: roomIds } } });
      await tx.ratePlan.deleteMany({ where: { buildingId: id } });
      await tx.service.deleteMany({ where: { buildingId: id } });
      await tx.buildingSetting.deleteMany({ where: { buildingId: id } });
      await tx.room.deleteMany({ where: { buildingId: id } });
      await tx.building.delete({ where: { id } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'building.delete', entity: 'building', entityId: id,
        before: { code: building.code, name: building.name, rooms: rooms.length, inquiries: inquiries.length },
        after: { cleanupPending: true, inquiryTasksStopped: stopIds.length, retainedTasks: retainedIds.length }, ip: ip ?? null } });
      return { id, code: building.code, cleanupPending: true };
    }, { timeout: Math.max(txTimeoutMs(), 60_000), maxWait: 10_000 });
  } catch (error) {
    // An unexpected concurrent or cross-building reference must roll back the whole delete.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003') {
      throw new ConflictException(ErrorCode.CONFLICT_STATE);
    }
    throw error;
  }
}
