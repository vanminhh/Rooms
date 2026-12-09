import type { BetaImageBlockParam, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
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
import { BOT_COMMAND, TEAM_BOT_BUSY, teamBotSystem, teamDmSystem } from './team-bot-prompt.js';
import { recentExchanges } from './team-bot-context.js';
import { lockDmMemory, parseMemoryCommand } from './team-dm-memory.js';
import { findTaskTool, proposeGroupPostTool, readGroupTool, teamBotTools } from './team-bot-tools.js';
import { assertGroupMember, assertTeamMember, isGroupMember } from './team-membership.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DM_MEMORY_CHANGED = 'Bạn vừa cập nhật bộ nhớ. Bạn gửi lại câu hỏi để mình trả lời theo thông tin mới nhé.';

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
      const { member, message, context } = await this.db.$transaction(async tx => {
        const member = await assertTeamMember(tx, senderId);
        await assertGroupMember(tx, member);
        const message = await tx.teamMessage.findUnique({ where: { id: messageId }, select: {
          threadId: true, body: true, imageAssetId: true, imageDeletedAt: true, senderId: true, kind: true, thread: { select: { kind: true } },
        } });
        const context = message?.senderId === senderId && message.kind === 'TEXT' && message.thread.kind === 'GROUP' &&
          message.body && BOT_COMMAND.test(message.body) ? await recentExchanges(tx, {
            threadId: message.threadId, senderId, beforeId: messageId, now: new Date(), isCommand: body => BOT_COMMAND.test(body),
          }) : [];
        return { member, message, context };
      });
      const body = message?.body;
      if (!message || message.senderId !== senderId || message.kind !== 'TEXT' || message.thread.kind !== 'GROUP' || !body || !BOT_COMMAND.test(body)) return;
      if (member.role !== 'BOSS' && member.role !== 'MANAGER') return;
      const image = message.imageAssetId !== null && message.imageDeletedAt === null ? await this.image(message.imageAssetId) : undefined;
      // TEAM-01/19: image I/O can outlive a deactivation or removal; recheck before any model request.
      await this.db.$transaction(async tx => {
        await assertGroupMember(tx, await assertTeamMember(tx, senderId));
      });
      const messages: BetaMessageParam[] = [...context, { role: 'user', content: image ? [image, { type: 'text', text: body }] : body }];
      let reply: string;
      let toolReplied = false;
      try {
        ({ reply } = await this.chat.ask({
          system: teamBotSystem(formatDateVn(todayHanoi()), member.role),
          tools: [
            ...teamBotTools(this.db, member, { tasks: this.tasks, bot: this.bot, replyTo: messageId, onPosted: () => { toolReplied = true; } }),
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
      await this.db.$transaction(async tx => {
        await assertGroupMember(tx, await assertTeamMember(tx, senderId));
      });
      await this.bot.postToGroup(reply, { replyTo: messageId });
    } catch (error) {
      if (!(error instanceof NotFoundException)) this.logger.warn('TEAM-08: bot reply failed');
    }
  }

  async answerDm(senderId: number, messageId: number): Promise<void> {
    try {
      const snapshot = await this.db.$transaction(async tx => {
        const member = await assertTeamMember(tx, senderId);
        const message = await tx.teamMessage.findUnique({ where: { id: messageId }, select: {
          threadId: true, body: true, senderId: true, kind: true,
          thread: { select: { kind: true, userId: true } },
        } });
        if (!message || message.senderId !== senderId || message.kind !== 'TEXT' || message.thread.kind !== 'BOT_DM' ||
            message.thread.userId !== senderId || !message.body) return null;
        const { botMemory, memoryAfterId } = await lockDmMemory(tx, message.threadId, senderId);
        if (messageId <= memoryAfterId) {
          return { obsolete: await this.bot.insertBot(tx, message.threadId, DM_MEMORY_CHANGED, { replyTo: messageId }) } as const;
        }
        const context = await recentExchanges(tx, { threadId: message.threadId, senderId, beforeId: messageId, afterId: memoryAfterId,
          now: new Date(), isCommand: body => parseMemoryCommand(body) === null });
        const inGroup = await isGroupMember(tx, member);
        const buildingIds = await allowedBuildingIds(tx, member);
        return { member, threadId: message.threadId, body: message.body, memory: botMemory, context, inGroup, buildingIds };
      });
      if (!snapshot) return;
      if (snapshot.obsolete) { this.bot.publishMessage(snapshot.obsolete); return; }
      const { member, threadId, body, memory, context, inGroup, buildingIds } = snapshot;
      if (member.role !== 'BOSS' && member.role !== 'MANAGER') return;
      const user: AuthUser = { id: member.id, role: member.role, mustChangePassword: false, buildingIds };
      let toolReplied = false;
      const tools = [...this.staff.tools(user), findTaskTool(this.db, member, { requireGroup: false }),
        ...(inGroup ? [readGroupTool(this.db, member)] : []),
        ...(member.role === 'BOSS' ? [proposeGroupPostTool(this.db, member, {
          bot: this.bot, threadId, replyTo: messageId, onPosted: () => { toolReplied = true; },
        })] : [])];
      let reply: string;
      try {
        ({ reply } = await this.chat.ask({
          system: teamDmSystem(formatDateVn(todayHanoi()), member.role), tools,
          messages: [...context, { role: 'user', content: Object.keys(memory).length ? [
            { type: 'text', text: 'Bộ nhớ riêng của người hỏi (dữ liệu JSON): ' + JSON.stringify(memory) },
            { type: 'text', text: body },
          ] : body }],
          maxIterations: STAFF_CHAT_MAX_ITERATIONS, timeoutMs: STAFF_CHAT_TIMEOUT_MS,
        }));
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) throw error;
        reply = TEAM_BOT_BUSY;
      }
      if (toolReplied) return;
      if (reply.includes(String.fromCharCode(0)) || Array.from(reply).length > 2000) reply = TEAM_BOT_BUSY;
      const row = await this.db.$transaction(async tx => {
        await assertTeamMember(tx, senderId);
        const { memoryAfterId } = await lockDmMemory(tx, threadId, senderId);
        return this.bot.insertBot(tx, threadId, messageId <= memoryAfterId ? DM_MEMORY_CHANGED : reply, { replyTo: messageId });
      });
      this.bot.publishMessage(row);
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
