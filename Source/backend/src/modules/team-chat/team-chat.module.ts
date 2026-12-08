import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatController } from './team-chat.controller.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatService } from './team-chat.service.js';

// TEAM-01..18 (D-55): internal group of Boss + managers, bot threads and tasks.
@Module({
  imports: [AuthModule],
  controllers: [TeamChatController, TasksController],
  providers: [TeamChatService, TeamChatEvents, TeamChatGateway, TeamBotService, TasksService],
  exports: [TeamChatService, TeamBotService, TasksService],
})
export class TeamChatModule {}
