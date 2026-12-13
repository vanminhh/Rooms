import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { signChatPhoto, signedContractAssetUrl, verifyChatPhoto } from '../files/files.service.js';
import { SendStaffDirectDto, SendTeamDmDto, type SendTeamMessageDto, TEAM_HISTORY_LIMIT, type TeamHistoryQuery, validateThreadBody } from './dto/team-chat.dto.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TeamAssistantService } from './team-assistant.service.js';
import { TeamBotService } from './team-bot.service.js';
import { applyMemoryCommand, memoryReplyParts, parseMemoryCommand, readTeamMemory, setTeamBotName } from './team-dm-memory.js';
import { DIRECT_MESSAGE_SELECT, TEAM_MESSAGE_SELECT, type TeamMessageRow, teamMessageView } from './team-message-view.js';
import { assertTeamMember, assertThreadAccess, botThreadId, groupThreadFor, groupThreadId, isGroupMember } from './team-membership.js';
import { PROPOSAL_TTL_MS } from './team-proposals.service.js';
import { groupMessagePayload, isGroupBotCommand } from './team-mentions.js';
import { assertDirectWriters, directThreadsFor, markDirectRead, openStaffDirect } from './staff-direct.js';

export { TEAM_MESSAGE_SELECT, teamMessageView } from './team-message-view.js';

const THREAD_TITLE = { GROUP: 'Nhóm Rooms', BOT_DM: 'Bot nhắc việc' } as const;

function isUsedPhoto(error: unknown) {
  return isUniqueOn(error, 'team_messages_image_asset_id_key', 'image_asset_id', 'imageAssetId',
    'team_message_photos_asset_id_key', 'asset_id', 'assetId');
}

async function replyPayload(tx: Prisma.TransactionClient, threadId: number, id?: number) {
  if (id === undefined) return undefined;
  const source = await tx.teamMessage.findUnique({
    where: { threadId_id: { threadId, id } },
    select: { body: true, sender: { select: { fullName: true } } },
  });
  if (!source) throw new NotFoundException();
  const author = source.sender?.fullName ?? (await readTeamMemory(tx)).name ?? 'Bot Rooms';
  const excerpt = Array.from(source.body ?? 'Ảnh').slice(0, 160).join('');
  return { quote: { messageId: id, author, excerpt } };
}

@Injectable()
export class TeamChatService {
  constructor(private readonly db: PrismaService, private readonly events: TeamChatEvents,
    private readonly assistant: TeamAssistantService, private readonly bot: TeamBotService) {}

  // TEAM-15/19: only current group members see GROUP; every team member has their own bot thread.
  threads(actor: AuthUser, includeDirect = false) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const ids = await isGroupMember(tx, member) ? [await groupThreadId(tx)] : [];
      ids.push(await botThreadId(tx, member.id));
      const { name } = await readTeamMemory(tx);
      const threads = [];
      for (const id of ids) {
        const thread = await tx.teamThread.findUniqueOrThrow({ where: { id }, select: { kind: true } });
        if (thread.kind !== 'GROUP' && thread.kind !== 'BOT_DM') continue;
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
      return includeDirect ? { threads: [...threads, ...await directThreadsFor(tx, member.id)], directMessaging: true } : { threads };
    });
  }

  openDirect(actor: AuthUser, peerId: number) {
    return this.db.$transaction(tx => openStaffDirect(tx, actor.id, peerId));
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
    const visible = await this.db.$transaction(async tx => assertThreadAccess(tx, await assertTeamMember(tx, actor.id), threadId));
    if (visible.kind !== 'STAFF_DM') await this.db.teamMessage.updateMany({
      where: { threadId, kind: 'TASK_PROPOSAL', proposalState: 'PENDING', createdAt: { lt: new Date(Date.now() - PROPOSAL_TTL_MS) } },
      data: { proposalState: 'EXPIRED' },
    });
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      const rows = await tx.teamMessage.findMany({
        where: { threadId, ...(query.beforeId === undefined ? {} : { id: { lt: query.beforeId } }) },
        orderBy: { id: 'desc' }, take: TEAM_HISTORY_LIMIT + 1, select: thread.kind === 'STAFF_DM' ? DIRECT_MESSAGE_SELECT : TEAM_MESSAGE_SELECT,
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
    const { message, receipt } = await this.db.$transaction(async tx => {
      const { member } = await groupThreadFor(tx, actor.id);
      const tags = await groupMessagePayload(tx, dto, actor.id);
      const reply = await replyPayload(tx, threadId, dto.replyToMessageId);
      const payload = reply ? { ...tags, ...reply } : tags;
      const row = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: actor.id, body: dto.body ?? null, imageAssetId, ...(payload && { payload }) },
        select: TEAM_MESSAGE_SELECT,
      }).catch((error: unknown) => {
        if (isUsedPhoto(error)) {
          throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { image: 'Ảnh này đã được dùng trong tin nhắn' } });
        }
        throw error;
      });
      const message = teamMessageView(row, actor.id);
      if (member.role === 'MANAGER' && message.body && isGroupBotCommand(message.body, message.payload)) {
        const body = message.body.normalize('NFC');
        const alias = /^@bot(?![\p{L}\p{N}_])/iu.test(body) ? 'bot' : (await readTeamMemory(tx)).name;
        if (alias && body.slice(1, 1 + alias.length).toLowerCase() === alias.toLowerCase()) {
          const command = parseMemoryCommand(body.slice(1 + alias.length).replace(/^[\s,:]+/u, ''));
          if (command?.kind === 'save') {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR SHARE`;
            const current = (await groupThreadFor(tx, actor.id)).member;
            if (current.role !== 'MANAGER') throw new ForbiddenException();
            const memory = await readTeamMemory(tx, 'write');
            const result = await applyMemoryCommand(tx, memory, command, threadId, current, row.id);
            const reply = typeof result === 'string' ? result : result.reply;
            return { message, receipt: await this.bot.insertBot(tx, threadId, reply, { replyTo: row.id }) };
          }
        }
      }
      return { message, receipt: null };
    });
    this.events.publish({ type: 'message', threadId, message, senderId: actor.id });
    if (receipt) this.bot.publishMessage(receipt);
    else if (isGroupBotCommand(message.body, message.payload)) this.assistant.answerLater(actor.id, message.id);
    return { message };
  }

  // TEAM-15/23: select the contract by the stored thread, never by fields in the request.
  async sendToThread(actor: AuthUser, threadId: number, input: unknown) {
    const thread = await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const target = await assertThreadAccess(tx, member, threadId);
      if (target.kind === 'BOT_DM' && member.role !== 'BOSS') throw new ForbiddenException();
      return target;
    });
    if (thread.kind === 'BOT_DM') return this.sendToBot(actor, threadId, await validateThreadBody(SendTeamDmDto, input));
    if (thread.kind !== 'STAFF_DM') throw new NotFoundException();
    const peerId = (thread.participantLowId === actor.id ? thread.participantHighId : thread.participantLowId)!;
    const dto = await validateThreadBody(SendStaffDirectDto, input);
    const images = dto.images ?? [];
    const repeatedPhoto = () => new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED, fields: { images: 'Ảnh bị trùng hoặc đã được dùng trong tin nhắn' },
    });
    if (new Set(images.map(image => image.assetId)).size !== images.length) throw repeatedPhoto();
    if (images.length) await this.db.$transaction(tx => assertDirectWriters(tx, actor.id, peerId));
    const assets = await Promise.all(images.map(image => verifyChatPhoto(threadId, actor.id, image, process.env, 'team')));
    const message = await this.db.$transaction(async tx => {
      await assertDirectWriters(tx, actor.id, peerId);
      // The pair is immutable. Serialize sends before allocating message IDs for the read cursor.
      await tx.$queryRaw`SELECT id FROM team_threads WHERE id = ${threadId} FOR UPDATE`;
      const payload = await replyPayload(tx, threadId, dto.replyToMessageId);
      const { id } = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: actor.id, body: dto.body ?? null, imageAssetId: assets[0], payload }, select: { id: true },
      });
      if (assets.length > 1) await tx.teamMessagePhoto.createMany({
        data: assets.slice(1).map((assetId, index) => ({ messageId: id, position: index + 2, assetId })),
      });
      const row = await tx.teamMessage.findUniqueOrThrow({ where: { id }, select: DIRECT_MESSAGE_SELECT });
      return teamMessageView(row, actor.id);
    }).catch((error: unknown) => {
      if (isUsedPhoto(error)) throw repeatedPhoto();
      throw error;
    });
    this.events.publish({ type: 'message', threadId, message, senderId: actor.id });
    return { message };
  }

  // TEAM-15: the owner writes in their own BOT_DM; the bot answers there.
  private async sendToBot(actor: AuthUser, threadId: number, dto: SendTeamDmDto) {
    const command = dto.body ? parseMemoryCommand(dto.body) : null;
    const imageAssetId = dto.image ? await verifyChatPhoto(threadId, actor.id, dto.image, process.env, 'team') : undefined;
    const { message, receipts, nameChanged } = await this.db.$transaction(async tx => {
      // Hold the account active while a command waits for the shared write lock.
      if (command && command.kind !== 'list') {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR SHARE`;
      }
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      if (thread.kind !== 'BOT_DM') throw new NotFoundException();
      if (member.role !== 'BOSS') throw new ForbiddenException();
      const memory = command ? await readTeamMemory(tx, command.kind === 'list' ? 'read' : 'write') : null;
      const payload = await replyPayload(tx, threadId, dto.replyToMessageId);
      const row = await tx.teamMessage.create({
        data: { threadId, kind: 'TEXT', senderId: member.id, body: dto.body ?? null, imageAssetId, payload }, select: TEAM_MESSAGE_SELECT,
      }).catch((error: unknown) => {
        if (isUsedPhoto(error)) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { image: 'Ảnh này đã được dùng trong tin nhắn' } });
        throw error;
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
  async markRead(actor: AuthUser, threadId: number, throughMessageId?: number) {
    const moved = await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      if (thread.kind === 'STAFF_DM') return markDirectRead(tx, member.id, threadId, throughMessageId);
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

  async signDirectPhoto(actor: AuthUser, threadId: number) {
    await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const thread = await assertThreadAccess(tx, member, threadId);
      if (thread.kind === 'BOT_DM') {
        if (member.role !== 'BOSS') throw new ForbiddenException();
        return;
      }
      if (thread.kind !== 'STAFF_DM') throw new NotFoundException();
      await assertDirectWriters(tx, actor.id, (thread.participantLowId === actor.id ? thread.participantHighId : thread.participantLowId)!);
    });
    return signChatPhoto(threadId, actor.id, process.env, new Date(), 'team');
  }

  // TEAM-18: a signed URL valid 5 minutes; none once the 90-day purge has run.
  photoUrl(actor: AuthUser, messageId: number, position = 1) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const message = await tx.teamMessage.findUnique({
        where: { id: messageId }, select: { threadId: true, imageAssetId: true, imageDeletedAt: true },
      });
      if (!message) throw new NotFoundException();
      const thread = await assertThreadAccess(tx, member, message.threadId);
      if (position > 1) {
        if (thread.kind !== 'STAFF_DM') throw new NotFoundException();
        const photo = await tx.teamMessagePhoto.findUnique({ where: { messageId_position: { messageId, position } },
          select: { assetId: true, deletedAt: true } });
        if (!photo || photo.deletedAt) throw new NotFoundException();
        return signedContractAssetUrl(photo.assetId);
      }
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
