import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { signChatPhoto, signedContractAssetUrl, verifyChatPhoto } from '../files/files.service.js';
import { type SendTeamMessageDto, TEAM_HISTORY_LIMIT, type TeamHistoryQuery } from './dto/team-chat.dto.js';
import { TeamChatEvents, type TeamMessageView } from './team-chat.events.js';
import { assertTeamMember, assertThreadAccess, botThreadId, groupThreadId } from './team-membership.js';

export const TEAM_MESSAGE_SELECT = {
  id: true, threadId: true, kind: true, senderId: true, body: true, imageAssetId: true, imageDeletedAt: true,
  payload: true, proposalState: true, createdAt: true, sender: { select: { fullName: true } },
} satisfies Prisma.TeamMessageSelect;
type MessageRow = Prisma.TeamMessageGetPayload<{ select: typeof TEAM_MESSAGE_SELECT }>;

export function teamMessageView(row: MessageRow, viewerId: number): TeamMessageView {
  return {
    id: row.id, threadId: row.threadId, kind: row.kind, mine: row.senderId === viewerId,
    senderName: row.sender?.fullName ?? null, body: row.body,
    hasImage: row.imageAssetId !== null && row.imageDeletedAt === null, imageExpired: row.imageDeletedAt !== null,
    payload: row.payload, proposalState: row.proposalState, createdAt: row.createdAt.toISOString(),
  };
}

const THREAD_TITLE = { GROUP: 'Nhóm Rooms', BOT_DM: 'Bot nhắc việc' } as const;

@Injectable()
export class TeamChatService {
  constructor(private readonly db: PrismaService, private readonly events: TeamChatEvents) {}

  // TEAM-14/15: the GROUP for every member, plus the manager's own bot thread.
  threads(actor: AuthUser) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const ids = [await groupThreadId(tx)];
      if (member.role === 'MANAGER') ids.push(await botThreadId(tx, member.id));
      const threads = [];
      for (const id of ids) {
        const thread = await tx.teamThread.findUniqueOrThrow({ where: { id }, select: { kind: true } });
        const mark = await tx.teamReadMark.findUnique({ where: { threadId_userId: { threadId: id, userId: member.id } } });
        const last = await tx.teamMessage.findFirst({ where: { threadId: id }, orderBy: { id: 'desc' }, select: { createdAt: true } });
        // TEAM-05: unread = after my mark, not written by me (bot messages count).
        const unread = await tx.teamMessage.count({
          where: {
            threadId: id, ...(mark ? { createdAt: { gt: mark.lastReadAt } } : {}),
            OR: [{ senderId: null }, { senderId: { not: member.id } }],
          },
        });
        threads.push({ id, kind: thread.kind, title: THREAD_TITLE[thread.kind], unread, lastMessageAt: last?.createdAt.toISOString() ?? null });
      }
      return { threads };
    });
  }

  // TEAM-03: newest first, pages of 50.
  history(actor: AuthUser, threadId: number, query: TeamHistoryQuery) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      await assertThreadAccess(tx, member, threadId);
      const rows = await tx.teamMessage.findMany({
        where: { threadId, ...(query.beforeId === undefined ? {} : { id: { lt: query.beforeId } }) },
        orderBy: { id: 'desc' }, take: TEAM_HISTORY_LIMIT + 1, select: TEAM_MESSAGE_SELECT,
      });
      return { messages: rows.slice(0, TEAM_HISTORY_LIMIT).map(row => teamMessageView(row, member.id)), hasMore: rows.length > TEAM_HISTORY_LIMIT };
    }, { isolationLevel: 'RepeatableRead' });
  }

  // TEAM-03/06: people write only in the GROUP; no message limit.
  async send(actor: AuthUser, dto: SendTeamMessageDto) {
    const threadId = await this.db.$transaction(async tx => {
      await assertTeamMember(tx, actor.id);
      return groupThreadId(tx);
    });
    // Provider I/O stays outside the write transaction; membership is checked again inside it.
    const imageAssetId = dto.image ? await verifyChatPhoto(threadId, actor.id, dto.image, process.env, 'team') : undefined;
    const message = await this.db.$transaction(async tx => {
      await assertTeamMember(tx, actor.id);
      const row = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: actor.id, body: dto.body ?? null, imageAssetId },
        select: TEAM_MESSAGE_SELECT,
      }).catch((error: unknown) => {
        if (isUniqueOn(error, 'team_messages_image_asset_id_key', 'image_asset_id', 'imageAssetId')) {
          throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { image: 'Ảnh này đã được dùng trong tin nhắn' } });
        }
        throw error;
      });
      return teamMessageView(row, actor.id);
    });
    this.events.publish({ type: 'message', threadId, message, senderId: actor.id });
    return { message };
  }

  // TEAM-05: the mark only moves forward, so a stale tab cannot move it back.
  async markRead(actor: AuthUser, threadId: number) {
    const moved = await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      await assertThreadAccess(tx, member, threadId);
      return tx.$executeRaw`
        INSERT INTO team_read_marks (thread_id, user_id, last_read_at) VALUES (${threadId}, ${member.id}, now())
        ON CONFLICT (thread_id, user_id) DO UPDATE SET last_read_at = EXCLUDED.last_read_at
        WHERE team_read_marks.last_read_at < EXCLUDED.last_read_at`;
    });
    if (moved > 0) this.events.publish({ type: 'read', threadId, userId: actor.id });
    return { ok: true };
  }

  // TEAM-18: private upload into team/<groupThreadId>, bound to the uploader.
  async signPhoto(actor: AuthUser) {
    const threadId = await this.db.$transaction(async tx => {
      await assertTeamMember(tx, actor.id);
      return groupThreadId(tx);
    });
    return signChatPhoto(threadId, actor.id, process.env, new Date(), 'team');
  }

  // TEAM-18: a signed URL valid 5 minutes; none once the 90-day purge has run.
  photoUrl(actor: AuthUser, messageId: number) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const message = await tx.teamMessage.findUnique({
        where: { id: messageId }, select: { threadId: true, imageAssetId: true, imageDeletedAt: true },
      });
      if (!message) throw new NotFoundException();
      await assertThreadAccess(tx, member, message.threadId);
      if (!message.imageAssetId || message.imageDeletedAt) throw new NotFoundException();
      return signedContractAssetUrl(message.imageAssetId);
    }, { isolationLevel: 'RepeatableRead' });
  }

  // TEAM-04: the socket asks before every delivery; NOT_FOUND means "not for this account any more".
  assertCanSee(userId: number, threadId: number) {
    return this.db.$transaction(async tx => {
      await assertThreadAccess(tx, await assertTeamMember(tx, userId), threadId);
    });
  }
}
