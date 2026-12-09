import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChatbotModule } from '../chatbot/chatbot.module.js';
import { TeamAssistantService } from './team-assistant.service.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatController } from './team-chat.controller.js';
import { TeamChatEventsModule } from './team-chat-events.module.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatService } from './team-chat.service.js';
import { TeamProposalsService } from './team-proposals.service.js';
import { TeamMembersService } from './team-members.service.js';

// TEAM-01..19 (D-55): internal group membership, bot threads and tasks.
@Module({
  imports: [AuthModule, ChatbotModule, TeamChatEventsModule],
  controllers: [TeamChatController, TasksController],
  providers: [TeamChatService, TeamChatGateway, TeamBotService, TasksService, TeamAssistantService, TeamProposalsService, TeamMembersService],
  exports: [TeamChatService, TeamBotService, TasksService],
})
export class TeamChatModule {}
