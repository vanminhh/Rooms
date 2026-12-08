import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TEAM_MESSAGE_SELECT, type TeamMessageRow, teamMessageView } from './team-message-view.js';
import { groupThreadId } from './team-membership.js';

@Injectable()
export class TeamBotService {
  constructor(private readonly prisma: PrismaService, private readonly events: TeamChatEvents) {}

  async postToGroup(body: string, payload?: Prisma.InputJsonObject): Promise<void> {
    const row = await this.prisma.$transaction(async tx => {
      const threadId = await groupThreadId(tx);
      return this.insertBot(tx, threadId, body, payload);
    });
    this.publishMessage(row);
  }

  // TEAM-15/16: a BOT line in a given thread (BOT_DM replies, later the morning reminder).
  async postToThread(threadId: number, body: string, payload?: Prisma.InputJsonObject): Promise<void> {
    const row = await this.prisma.$transaction(tx => this.insertBot(tx, threadId, body, payload));
    this.publishMessage(row);
  }

  // TEAM-15: the caller publishes only after its transaction commits.
  async insertBot(tx: Prisma.TransactionClient, threadId: number, body: string, payload?: Prisma.InputJsonObject): Promise<TeamMessageRow> {
    return tx.teamMessage.create({
      data: { threadId, kind: 'BOT', senderId: null, body, ...(payload === undefined ? {} : { payload }) },
      select: TEAM_MESSAGE_SELECT,
    });
  }

  // TEAM-09/10: the caller validates and writes the proposal in its transaction, then publishes after commit.
  async postProposal(tx: Prisma.TransactionClient, body: string, payload: Prisma.InputJsonObject, threadId?: number): Promise<TeamMessageRow> {
    const targetId = threadId ?? await groupThreadId(tx);
    return tx.teamMessage.create({
      data: { threadId: targetId, kind: 'TASK_PROPOSAL', senderId: null, body, payload, proposalState: 'PENDING' },
      select: TEAM_MESSAGE_SELECT,
    });
  }

  // TEAM-04/07/09: never call this until the message transaction commits.
  publishMessage(row: TeamMessageRow): void {
    this.events.publish({ type: 'message', threadId: row.threadId, message: teamMessageView(row, 0), senderId: null });
  }

  publishProposal(row: TeamMessageRow): void {
    this.events.publish({ type: 'proposal', threadId: row.threadId, message: teamMessageView(row, 0) });
  }
}
