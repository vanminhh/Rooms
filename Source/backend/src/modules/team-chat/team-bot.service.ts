import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TEAM_MESSAGE_SELECT, teamMessageView } from './team-message-view.js';
import { groupThreadId } from './team-membership.js';

@Injectable()
export class TeamBotService {
  constructor(private readonly prisma: PrismaService, private readonly events: TeamChatEvents) {}

  async postToGroup(body: string): Promise<void> {
    const row = await this.prisma.$transaction(async tx => {
      const threadId = await groupThreadId(tx);
      return tx.teamMessage.create({
        data: { threadId, kind: 'BOT', senderId: null, body },
        select: TEAM_MESSAGE_SELECT,
      });
    });
    // TEAM-04/07: publish only once the bot message is committed.
    this.events.publish({ type: 'message', threadId: row.threadId, message: teamMessageView(row, 0), senderId: null });
  }
}
