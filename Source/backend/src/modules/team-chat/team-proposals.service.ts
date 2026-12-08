import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { assertTeamMember, assertThreadAccess } from './team-membership.js';
import { TEAM_MESSAGE_SELECT, teamMessageView } from './team-message-view.js';
import type { TaskProposalPayload } from './team-text.js';

export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
type Actor = Pick<AuthUser, 'id'>;

@Injectable()
export class TeamProposalsService {
  private readonly logger = new Logger(TeamProposalsService.name);

  constructor(private readonly db: PrismaService, private readonly tasks: TasksService, private readonly bot: TeamBotService) {}

  async confirm(actor: Actor, id: number, now = new Date()) {
    const result = await this.db.$transaction(async tx => {
      const { card, payload: p } = await this.readCard(tx, actor, id);
      if (card.proposalState !== 'PENDING') throw new ConflictException(ErrorCode.CONFLICT_STATE);
      if (this.isExpired(card, now)) {
        await this.claim(tx, id, 'EXPIRED');
        return { row: await this.readMessage(tx, id), expired: true as const };
      }

      let line: string;
      if (p.action === 'CREATE') {
        const { data, assignee } = await this.tasks.checkCreate(tx, actor, {
          assigneeId: p.assigneeId, title: p.title, repeat: p.repeat,
          buildingId: p.buildingId ?? undefined, dueDate: p.dueDate ?? undefined,
        });
        await this.claim(tx, id, 'CONFIRMED');
        try { await tx.task.create({ data: { ...data, sourceMessageId: id } }); }
        catch (error) {
          if (isUniqueOn(error, 'tasks_source_message_id_key', 'source_message_id', 'sourceMessageId')) {
            throw new ConflictException(ErrorCode.CONFLICT_STATE);
          }
          throw error;
        }
        line = `Đã giao: ${p.title} cho @${assignee.fullName}`;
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
    try { await this.bot.postToGroup(result.line); }
    catch (error) { this.logger.warn(`TEAM-10: group post failed for proposal ${id}: ${error instanceof Error ? error.name : 'unknown'}`); }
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
        Array.isArray(card.payload) || card.payload.type !== 'proposal') throw new NotFoundException();
    await assertThreadAccess(tx, member, card.threadId);
    if (card.payload.senderId !== member.id) throw new NotFoundException();
    if (card.payload.action !== 'CREATE' && card.payload.action !== 'CHANGE') throw new NotFoundException();
    // TEAM-09 creates this validated, immutable payload; the caller supplies only the card id.
    const payload = card.payload as unknown as TaskProposalPayload;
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
