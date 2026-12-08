import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChatbotModule } from '../chatbot/chatbot.module.js';
import { TeamAssistantService } from './team-assistant.service.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatController } from './team-chat.controller.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatService } from './team-chat.service.js';
import { TeamProposalsService } from './team-proposals.service.js';

// TEAM-01..18 (D-55): internal group of Boss + managers, bot threads and tasks.
@Module({
  imports: [AuthModule, ChatbotModule],
  controllers: [TeamChatController, TasksController],
  providers: [TeamChatService, TeamChatEvents, TeamChatGateway, TeamBotService, TasksService, TeamAssistantService, TeamProposalsService],
  exports: [TeamChatService, TeamBotService, TasksService],
})
export class TeamChatModule {}
