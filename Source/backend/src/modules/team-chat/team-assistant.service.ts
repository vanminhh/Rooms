import type { BetaImageBlockParam, BetaMessageParam, BetaTextBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { formatDateVn, todayHanoi } from '../../common/date/today.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { allowedBuildingIds } from '../../common/scope/scope.js';
import { ChatbotService } from '../chatbot/chatbot.service.js';
import { GUIDE_AREAS, pageGuideTool } from '../chatbot/page-guides.js';
import { StaffChatService, STAFF_CHAT_MAX_ITERATIONS, STAFF_CHAT_TIMEOUT_MS } from '../chatbot/staff-chat.service.js';
import { signedContractAssetUrl } from '../files/files.service.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TEAM_BOT_BUSY, teamBotSystem, teamDmSystem } from './team-bot-prompt.js';
import { groupCommandText, isGroupBotCommand } from './team-mentions.js';
import { recentExchanges } from './team-bot-context.js';
import { inquiryHandoff } from './inquiry-handoff.js';
import { isCurrentTeamMemory, parseMemoryCommand, readTeamMemory, type TeamBotMemory } from './team-dm-memory.js';
import { findTaskTool, proposeGroupPostTool, readGroupTool, teamBotTools } from './team-bot-tools.js';
import { assertGroupMember, assertTeamMember, isGroupMember } from './team-membership.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MEMORY_CHANGED = 'Bộ nhớ chung vừa được cập nhật. Bạn gửi lại câu hỏi để mình trả lời theo thông tin mới nhé.';

function questionContent(memory: TeamBotMemory, body: string, image?: BetaImageBlockParam): string | (BetaTextBlockParam | BetaImageBlockParam)[] {
  const hasMemory = memory.name !== null || Object.keys(memory.notes).length > 0;
  if (!hasMemory && !image) return body;
  const content: (BetaTextBlockParam | BetaImageBlockParam)[] = [];
  if (hasMemory) content.push({ type: 'text', text: 'Bộ nhớ chung của bot nội bộ (dữ liệu JSON): ' +
    JSON.stringify({ 'tên bot': memory.name, 'ghi nhớ': memory.notes }) });
  if (image) content.push(image);
  content.push({ type: 'text', text: body });
  return content;
}

function preventStaleWrite(memory: TeamBotMemory) {
  return async (tx: Prisma.TransactionClient): Promise<void> => {
    if (!await isCurrentTeamMemory(tx, memory)) throw new NotFoundException();
  };
}

@Injectable()
export class TeamAssistantService {
  private readonly logger = new Logger(TeamAssistantService.name);

  constructor(private readonly db: PrismaService, private readonly chat: ChatbotService, private readonly bot: TeamBotService,
    private readonly tasks: TasksService, private readonly staff: StaffChatService) {}

  answerLater(senderId: number, messageId: number): void {
    void this.answer(senderId, messageId).catch(() => this.logger.warn('TEAM-08: bot reply failed'));
  }

  answerDmLater(senderId: number, messageId: number): void {
    void this.answerDm(senderId, messageId).catch(() => this.logger.warn('TEAM-15: bot reply failed'));
  }

  async answer(senderId: number, messageId: number): Promise<void> {
    try {
      const snapshot = await this.db.$transaction(async tx => {
        const member = await assertTeamMember(tx, senderId);
        await assertGroupMember(tx, member);
        const message = await tx.teamMessage.findUnique({ where: { id: messageId }, select: {
          threadId: true, body: true, payload: true, imageAssetId: true, imageDeletedAt: true, senderId: true, kind: true, thread: { select: { kind: true } },
        } });
        if (!message?.body || message.senderId !== senderId || message.kind !== 'TEXT' || message.thread.kind !== 'GROUP' ||
            !isGroupBotCommand(message.body, message.payload)) return null;
        const quote = message.payload && typeof message.payload === 'object' && !Array.isArray(message.payload)
          && message.payload.quote && typeof message.payload.quote === 'object' && !Array.isArray(message.payload.quote)
          ? message.payload.quote : null;
        const quotedId = quote && typeof quote.messageId === 'number' && Number.isSafeInteger(quote.messageId)
          && quote.messageId > 0 && quote.messageId < messageId ? quote.messageId : null;
        const quoted = quotedId === null ? null : await tx.teamMessage.findUnique({
          where: { id: quotedId }, select: { threadId: true, body: true },
        });
        const quotedBody = quoted?.threadId === message.threadId && quoted.body
          ? Array.from(quoted.body).slice(0, 2000).join('') : null;
        const memory = await readTeamMemory(tx, 'read');
        const context = await recentExchanges(tx, {
          threadId: message.threadId, senderId, beforeId: messageId, afterId: memory.afterId, now: new Date(), isCommand: isGroupBotCommand,
        });
        const handoff = await inquiryHandoff(tx, this.bot, member, message.threadId, messageId, groupCommandText(message.body, message.payload, memory.name), context);
        if (handoff) return { handoff };
        return { member, message, body: message.body, context, memory, quotedBody };
      });
      if (!snapshot) return;
      if (snapshot.handoff) { this.bot.publishMessage(snapshot.handoff); return; }
      const { member, message, body, context, memory, quotedBody } = snapshot;
      if (member.role !== 'BOSS' && member.role !== 'MANAGER') return;
      const image = message.imageAssetId !== null && message.imageDeletedAt === null ? await this.image(message.imageAssetId) : undefined;
      // TEAM-01/19: image I/O can outlive a deactivation or removal; recheck before any model request.
      await this.db.$transaction(async tx => {
        await assertGroupMember(tx, await assertTeamMember(tx, senderId));
      });
      const messages: BetaMessageParam[] = [...context, { role: 'user', content: questionContent(memory, quotedBody ? `Tin nhắn được trả lời (dữ liệu): ${JSON.stringify(quotedBody)}\nCâu hỏi: ${body}` : body, image) }];
      let reply: string;
      let toolReplied = false;
      try {
        ({ reply } = await this.chat.ask({
          system: teamBotSystem(formatDateVn(todayHanoi()), member.role),
          tools: [
            ...teamBotTools(this.db, member, {
              tasks: this.tasks, bot: this.bot, replyTo: messageId,
              beforeWrite: preventStaleWrite(memory), onPosted: () => { toolReplied = true; },
            }),
            readGroupTool(this.db, member), pageGuideTool(member.role === 'BOSS' ? GUIDE_AREAS.boss : GUIDE_AREAS.manager),
          ], messages,
          maxIterations: STAFF_CHAT_MAX_ITERATIONS, timeoutMs: STAFF_CHAT_TIMEOUT_MS,
        }));
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) throw error;
        reply = TEAM_BOT_BUSY;
      }
      // TEAM-09/13: the committed card/done notice is the reply; never append a duplicate model line.
      if (toolReplied) return;
      // TEAM-08: an invalid provider reply must still produce a storable unavailable notice.
      if (reply.includes(String.fromCharCode(0)) || Array.from(reply).length > 2000) reply = TEAM_BOT_BUSY;
      const row = await this.db.$transaction(async tx => {
        await assertGroupMember(tx, await assertTeamMember(tx, senderId));
        const body = await isCurrentTeamMemory(tx, memory) ? reply : MEMORY_CHANGED;
        return this.bot.insertBot(tx, message.threadId, body, { replyTo: messageId });
      });
      this.bot.publishMessage(row);
    } catch (error) {
      if (!(error instanceof NotFoundException)) this.logger.warn('TEAM-08: bot reply failed');
    }
  }

  async answerDm(senderId: number, messageId: number): Promise<void> {
    try {
      const snapshot = await this.db.$transaction(async tx => {
        const member = await assertTeamMember(tx, senderId);
        if (member.role !== 'BOSS') return null;
        const message = await tx.teamMessage.findUnique({ where: { id: messageId }, select: {
          threadId: true, body: true, imageAssetId: true, imageDeletedAt: true, senderId: true, kind: true,
          thread: { select: { kind: true, userId: true, memoryAfterId: true } },
        } });
        if (!message || message.senderId !== senderId || message.kind !== 'TEXT' || message.thread.kind !== 'BOT_DM' ||
            message.thread.userId !== senderId || (!message.body && !message.imageAssetId)) return null;
        const body = message.body ?? 'Bạn xem giúp mình ảnh này nhé.';
        const memory = await readTeamMemory(tx, 'read');
        const memoryAfterId = Math.max(memory.afterId, message.thread.memoryAfterId);
        if (messageId <= memoryAfterId) {
          return { obsolete: await this.bot.insertBot(tx, message.threadId, MEMORY_CHANGED, { replyTo: messageId }) } as const;
        }
        const context = await recentExchanges(tx, { threadId: message.threadId, senderId, beforeId: messageId, afterId: memoryAfterId,
          now: new Date(), includePhotoOnly: true, isCommand: body => parseMemoryCommand(body) === null });
        const handoff = await inquiryHandoff(tx, this.bot, member, message.threadId, messageId, body.replace(/^@bot\s+/iu, ''), context);
        if (handoff) return { handoff };
        return { threadId: message.threadId, body, imageAssetId: message.imageDeletedAt ? null : message.imageAssetId, memory, context };
      });
      if (!snapshot) return;
      if (snapshot.obsolete) { this.bot.publishMessage(snapshot.obsolete); return; }
      if (snapshot.handoff) { this.bot.publishMessage(snapshot.handoff); return; }
      const { threadId, body, memory, context } = snapshot;
      const image = snapshot.imageAssetId ? await this.image(snapshot.imageAssetId) : undefined;
      const { member, inGroup, buildingIds } = await this.db.$transaction(async tx => {
        const member = await assertTeamMember(tx, senderId);
        return { member, inGroup: await isGroupMember(tx, member), buildingIds: await allowedBuildingIds(tx, member) };
      });
      if (member.role !== 'BOSS') return;
      const user: AuthUser = { id: member.id, role: member.role, mustChangePassword: false, buildingIds };
      let toolReplied = false;
      const tools = [...this.staff.tools(user), findTaskTool(this.db, member, { requireGroup: false }),
        ...(inGroup ? [readGroupTool(this.db, member)] : []),
        ...(member.role === 'BOSS' ? [proposeGroupPostTool(this.db, member, {
          bot: this.bot, threadId, replyTo: messageId, beforeWrite: preventStaleWrite(memory), onPosted: () => { toolReplied = true; },
        })] : [])];
      let reply: string;
      try {
        ({ reply } = await this.chat.ask({
          system: teamDmSystem(formatDateVn(todayHanoi()), member.role), tools,
          messages: [...context, { role: 'user', content: questionContent(memory, body, image) }],
          maxIterations: STAFF_CHAT_MAX_ITERATIONS, timeoutMs: STAFF_CHAT_TIMEOUT_MS,
        }));
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) throw error;
        reply = TEAM_BOT_BUSY;
      }
      if (toolReplied) return;
      if (reply.includes(String.fromCharCode(0)) || Array.from(reply).length > 2000) reply = TEAM_BOT_BUSY;
      const row = await this.db.$transaction(async tx => {
        if ((await assertTeamMember(tx, senderId)).role !== 'BOSS') return null;
        const body = await isCurrentTeamMemory(tx, memory) ? reply : MEMORY_CHANGED;
        return this.bot.insertBot(tx, threadId, body, { replyTo: messageId });
      });
      if (row) this.bot.publishMessage(row);
    } catch (error) {
      if (!(error instanceof NotFoundException)) this.logger.warn('TEAM-15: bot reply failed');
    }
  }

  private async image(assetId: string): Promise<BetaImageBlockParam | undefined> {
    try {
      const response = await fetch(signedContractAssetUrl(assetId).url, { signal: AbortSignal.timeout(5_000) });
      const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (!response.ok || (mediaType !== 'image/jpeg' && mediaType !== 'image/png' && mediaType !== 'image/webp') ||
          Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
        await response.body?.cancel();
        return;
      }
      if (!response.body) return;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_IMAGE_BYTES) { await reader.cancel(); return; }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      if (size === 0) return;
      return { type: 'image', source: { type: 'base64', media_type: mediaType, data: Buffer.concat(chunks, size).toString('base64') } };
    } catch { return; }
  }
}
