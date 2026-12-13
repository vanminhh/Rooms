import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { formatDateOnly } from '../../common/date/today.js';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { assignViewing } from '../viewings/viewing-assignment.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { assertTeamMember, assertThreadAccess, botThreadId, groupThreadId } from './team-membership.js';
import { TEAM_MESSAGE_SELECT, type TeamMessageRow, teamMessageView } from './team-message-view.js';
import { GROUP_POST_SUFFIX, type GroupPostPayload, type TaskProposalPayload, type ViewingAssignmentPayload, viewingAssignmentDetails } from './team-text.js';

export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
type Actor = Pick<AuthUser, 'id'>;
type Confirmation = { row: TeamMessageRow } & (
  { expired: true } | { expired: false; line: string } | { expired: false; posts: TeamMessageRow[] }
);

@Injectable()
export class TeamProposalsService {
  private readonly logger = new Logger(TeamProposalsService.name);

  constructor(private readonly db: PrismaService, private readonly tasks: TasksService, private readonly bot: TeamBotService) {}

  async confirm(actor: Actor, id: number, now = new Date()) {
    const result = await this.db.$transaction(async (tx): Promise<Confirmation> => {
      const { member, card, payload: p } = await this.readCard(tx, actor, id);
      if (card.proposalState !== 'PENDING') throw new ConflictException(ErrorCode.CONFLICT_STATE);
      if (this.isExpired(card, now)) {
        await this.claim(tx, id, 'EXPIRED');
        return { row: await this.readMessage(tx, id), expired: true as const };
      }

      if (p.type === 'group_post') {
        if (member.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
        await this.claim(tx, id, 'CONFIRMED');
        const post = await this.bot.insertBot(tx, await groupThreadId(tx), p.text + GROUP_POST_SUFFIX,
          { type: 'group_post', proposalId: id });
        return { row: await this.readMessage(tx, id), posts: [post], expired: false };
      }

      if (p.type === 'viewing_assignment') {
        await this.claim(tx, id, 'CONFIRMED');
        const viewing = await assignViewing(tx, member, p.viewingId, p.assigneeId, p.expectedAssigneeId);
        if ((viewing.visitAt?.toISOString() ?? null) !== p.visitAt ||
            (viewing.visitDate ? formatDateOnly(viewing.visitDate) : null) !== p.visitDate || viewing.timeSlot !== p.timeSlot) {
          throw new ConflictException(ErrorCode.CONFLICT_STATE);
        }
        const details = viewingAssignmentDetails(viewing.roomCode, viewing.buildingName,
          viewing.visitAt, viewing.visitDate, viewing.timeSlot);
        const link = `/ql/lich-hen?id=${viewing.viewingId}`;
        const payload = { type: 'viewing_assigned', viewingId: viewing.viewingId, assigneeId: viewing.assigneeId, proposalId: id };
        const groupPost = await this.bot.insertBot(tx, await groupThreadId(tx),
          `Đã chuyển lịch hẹn từ @${viewing.responsibleName} sang @${viewing.assigneeName}.\n${details}\nXem: ${link}`, payload);
        const privatePost = await this.bot.insertBot(tx, await botThreadId(tx, viewing.assigneeId),
          `Bạn được giao phụ trách lịch hẹn xem phòng.\n${details}\nXem: ${link}`, payload);
        return { row: await this.readMessage(tx, id), posts: [groupPost, privatePost], expired: false };
      }

      let line: string;
      if (p.action === 'CREATE') {
        const { data, member, assignee } = await this.tasks.checkCreate(tx, actor, {
          assigneeId: p.assigneeId, title: p.title, repeat: p.repeat,
          buildingId: p.buildingId ?? undefined, dueDate: p.dueDate ?? undefined,
        });
        if (p.inquiryId !== undefined && (member.role !== 'BOSS' || assignee.role !== 'MANAGER')) {
          throw new ForbiddenException(ErrorCode.FORBIDDEN);
        }
        await this.claim(tx, id, 'CONFIRMED');
        let task: { id: number };
        try { task = await tx.task.create({ data: { ...data, sourceMessageId: id }, select: { id: true } }); }
        catch (error) {
          if (isUniqueOn(error, 'tasks_source_message_id_key', 'source_message_id', 'sourceMessageId')) {
            throw new ConflictException(ErrorCode.CONFLICT_STATE);
          }
          throw error;
        }
        line = `Đã giao: ${p.title} cho @${assignee.fullName}`;
        if (p.inquiryId !== undefined) {
          // Claim the inquiry as well as the card. Two different cards may refer to the same request.
          const linked = await tx.publicInquiry.updateMany({
            where: { id: p.inquiryId, recipientId: member.id, status: 'PENDING', taskId: null },
            data: { recipientId: assignee.id, taskId: task.id },
          });
          if (linked.count !== 1) throw new ConflictException(ErrorCode.CONFLICT_STATE);
          line += ` · Yêu cầu khách #${p.inquiryId}`;
          const post = await this.bot.insertBot(tx, await groupThreadId(tx), line,
            { type: 'public_inquiry', inquiryId: p.inquiryId, recipientId: assignee.id });
          return { row: await this.readMessage(tx, id), posts: [post], expired: false };
        }
      } else {
        const { data, task } = await this.tasks.checkChange(tx, actor, p.taskId, p.stop ? {} : p.changes, p.stop === true);
        await this.claim(tx, id, 'CONFIRMED');
        const changed = await tx.task.updateMany({ where: { id: p.taskId, isActive: true }, data });
        if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        const title = 'title' in data && typeof data.title === 'string' ? data.title : task.title;
        line = p.stop ? `Đã dừng: ${title}` : `Đã cập nhật: ${title}`;
      }
      return { row: await this.readMessage(tx, id), expired: false as const, line };
    });

    this.bot.publishProposal(result.row);
    // A-43: report conflict only after EXPIRED has committed and its event has been published.
    if (result.expired) throw new ConflictException(ErrorCode.CONFLICT_STATE);
    if ('posts' in result) result.posts.forEach(post => this.bot.publishMessage(post));
    else {
      try { await this.bot.postToGroup(result.line); }
      catch (error) { this.logger.warn(`TEAM-10: group post failed for proposal ${id}: ${error instanceof Error ? error.name : 'unknown'}`); }
    }
    return { message: teamMessageView(result.row, actor.id) };
  }

  async cancel(actor: Actor, id: number, now = new Date()) {
    const result = await this.db.$transaction(async tx => {
      const { card } = await this.readCard(tx, actor, id);
      if (card.proposalState !== 'PENDING') throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const expired = this.isExpired(card, now);
      await this.claim(tx, id, expired ? 'EXPIRED' : 'CANCELLED');
      return { row: await this.readMessage(tx, id), expired };
    });
    this.bot.publishProposal(result.row);
    if (result.expired) throw new ConflictException(ErrorCode.CONFLICT_STATE);
    return { message: teamMessageView(result.row, actor.id) };
  }

  private async readCard(tx: Prisma.TransactionClient, actor: Actor, id: number) {
    const member = await assertTeamMember(tx, actor.id);
    const card = await tx.teamMessage.findUnique({ where: { id }, select: {
      threadId: true, kind: true, proposalState: true, payload: true, createdAt: true,
    } });
    if (!card || card.kind !== 'TASK_PROPOSAL' || !card.payload || typeof card.payload !== 'object' ||
        Array.isArray(card.payload) || (card.payload.type !== 'proposal' && card.payload.type !== 'group_post' &&
          card.payload.type !== 'viewing_assignment')) throw new NotFoundException();
    await assertThreadAccess(tx, member, card.threadId);
    if (card.payload.senderId !== member.id) throw new NotFoundException();
    if (card.payload.type === 'proposal' && card.payload.action !== 'CREATE' && card.payload.action !== 'CHANGE') throw new NotFoundException();
    if (card.payload.type === 'group_post' && typeof card.payload.text !== 'string') throw new NotFoundException();
    if (card.payload.type === 'viewing_assignment' && ![card.payload.viewingId, card.payload.assigneeId, card.payload.expectedAssigneeId]
      .every(value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) throw new NotFoundException();
    // TEAM-09 creates this validated, immutable payload; the caller supplies only the card id.
    const payload = card.payload as unknown as TaskProposalPayload | GroupPostPayload | ViewingAssignmentPayload;
    return { member, card, payload };
  }

  private isExpired(card: { createdAt: Date }, now: Date): boolean {
    return card.createdAt.getTime() < now.getTime() - PROPOSAL_TTL_MS;
  }

  private async claim(tx: Prisma.TransactionClient, id: number, state: 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'): Promise<void> {
    const changed = await tx.teamMessage.updateMany({ where: { id, proposalState: 'PENDING' }, data: { proposalState: state } });
    if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
  }

  private readMessage(tx: Prisma.TransactionClient, id: number) {
    return tx.teamMessage.findUniqueOrThrow({ where: { id }, select: TEAM_MESSAGE_SELECT });
  }
}
