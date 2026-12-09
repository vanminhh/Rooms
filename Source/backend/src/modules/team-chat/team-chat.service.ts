import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { signChatPhoto, signedContractAssetUrl, verifyChatPhoto } from '../files/files.service.js';
import { type SendTeamDmDto, type SendTeamMessageDto, TEAM_HISTORY_LIMIT, type TeamHistoryQuery } from './dto/team-chat.dto.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TeamAssistantService } from './team-assistant.service.js';
import { TeamBotService } from './team-bot.service.js';
import { applyMemoryCommand, memoryReplyParts, parseMemoryCommand, readTeamMemory, setTeamBotName } from './team-dm-memory.js';
import { TEAM_MESSAGE_SELECT, type TeamMessageRow, teamMessageView } from './team-message-view.js';
import { assertTeamMember, assertThreadAccess, botThreadId, groupThreadFor, groupThreadId, isGroupMember } from './team-membership.js';
import { PROPOSAL_TTL_MS } from './team-proposals.service.js';
import { groupMessagePayload, isGroupBotCommand } from './team-mentions.js';

export { TEAM_MESSAGE_SELECT, teamMessageView } from './team-message-view.js';

const THREAD_TITLE = { GROUP: 'Nhóm Rooms', BOT_DM: 'Bot nhắc việc' } as const;

@Injectable()
export class TeamChatService {
  constructor(private readonly db: PrismaService, private readonly events: TeamChatEvents,
    private readonly assistant: TeamAssistantService, private readonly bot: TeamBotService) {}

  // TEAM-15/19: only current group members see GROUP; every team member has their own bot thread.
  threads(actor: AuthUser) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const ids = await isGroupMember(tx, member) ? [await groupThreadId(tx)] : [];
      ids.push(await botThreadId(tx, member.id));
      const { name } = await readTeamMemory(tx);
      const threads = [];
      for (const id of ids) {
        const thread = await tx.teamThread.findUniqueOrThrow({ where: { id }, select: { kind: true } });
        const botName = thread.kind === 'BOT_DM' ? name : null;
        const mark = await tx.teamReadMark.findUnique({ where: { threadId_userId: { threadId: id, userId: member.id } } });
        const last = await tx.teamMessage.findFirst({ where: { threadId: id }, orderBy: { id: 'desc' }, select: { createdAt: true } });
        // TEAM-05: unread = after my mark, not written by me (bot messages count).
        const unread = await tx.teamMessage.count({
          where: {
            threadId: id, ...(mark ? { createdAt: { gt: mark.lastReadAt } } : {}),
            OR: [{ senderId: null }, { senderId: { not: member.id } }],
          },
        });
        threads.push({ id, kind: thread.kind, title: botName ?? THREAD_TITLE[thread.kind], ...(botName && { botName }),
          unread, lastMessageAt: last?.createdAt.toISOString() ?? null });
      }
      return { threads };
    });
  }

  async renameBot(actor: AuthUser, threadId: number, name: string | null) {
    const changed = await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR SHARE`;
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      if (thread.kind !== 'BOT_DM') throw new NotFoundException();
      if (member.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
      return setTeamBotName(tx, await readTeamMemory(tx, 'write'), name, member.id);
    });
    if (changed) this.events.publish({ type: 'bot-name' });
    return { botName: name, title: name ?? THREAD_TITLE.BOT_DM };
  }

  // TEAM-03: newest first, pages of 50.
  async history(actor: AuthUser, threadId: number, query: TeamHistoryQuery) {
    // TEAM-01/A-43: authorize the expiry write, then keep it outside the RR history snapshot.
    await this.db.$transaction(async tx => {
      await assertThreadAccess(tx, await assertTeamMember(tx, actor.id), threadId);
    });
    await this.db.teamMessage.updateMany({
      where: { threadId, kind: 'TASK_PROPOSAL', proposalState: 'PENDING', createdAt: { lt: new Date(Date.now() - PROPOSAL_TTL_MS) } },
      data: { proposalState: 'EXPIRED' },
    });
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
      return (await groupThreadFor(tx, actor.id)).threadId;
    });
    // Provider I/O stays outside the write transaction; membership is checked again inside it.
    const imageAssetId = dto.image ? await verifyChatPhoto(threadId, actor.id, dto.image, process.env, 'team') : undefined;
    const message = await this.db.$transaction(async tx => {
      await groupThreadFor(tx, actor.id);
      const payload = await groupMessagePayload(tx, dto, actor.id);
      const row = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: actor.id, body: dto.body ?? null, imageAssetId, ...(payload && { payload }) },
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
    if (isGroupBotCommand(message.body, message.payload)) this.assistant.answerLater(actor.id, message.id);
    return { message };
  }

  // TEAM-15: the owner writes in their own BOT_DM; the bot answers there.
  async sendToBot(actor: AuthUser, threadId: number, dto: SendTeamDmDto) {
    const command = parseMemoryCommand(dto.body);
    const { message, receipts, nameChanged } = await this.db.$transaction(async tx => {
      // Hold the account active while a command waits for the shared write lock.
      if (command && command.kind !== 'list') {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR SHARE`;
      }
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      if (thread.kind !== 'BOT_DM') throw new NotFoundException();
      const memory = command ? await readTeamMemory(tx, command.kind === 'list' ? 'read' : 'write') : null;
      const row = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: member.id, body: dto.body }, select: TEAM_MESSAGE_SELECT,
      });
      const receipts: TeamMessageRow[] = [];
      let renamed = false;
      if (command && memory) {
        const result = await applyMemoryCommand(tx, memory, command, threadId, member, row.id);
        const reply = typeof result === 'string' ? result : result.reply;
        renamed = typeof result !== 'string' && result.nameChanged;
        for (const part of memoryReplyParts(reply)) receipts.push(await this.bot.insertBot(tx, threadId, part, { replyTo: row.id }));
      }
      return { message: teamMessageView(row, member.id), receipts, nameChanged: renamed };
    });
    this.events.publish({ type: 'message', threadId, message, senderId: actor.id });
    for (const receipt of receipts) this.bot.publishMessage(receipt);
    if (nameChanged) this.events.publish({ type: 'bot-name' });
    if (!receipts.length) this.assistant.answerDmLater(actor.id, message.id);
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
      return (await groupThreadFor(tx, actor.id)).threadId;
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
