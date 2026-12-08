import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { BuildingsModule } from '../buildings/buildings.module.js';
import { ContractsModule } from '../contracts/contracts.module.js';
import { MailerModule } from '../mailer/mailer.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { anthropicProvider } from './anthropic.provider.js';
import { ChatbotService } from './chatbot.service.js';
import { ManagerChatEvents } from './manager-chat.events.js';
import { ManagerChatGateway } from './manager-chat.gateway.js';
import { ManagerChatNotices } from './manager-chat-notices.js';
import { ManagerChatService } from './manager-chat.service.js';
import { PublicChatController } from './public-chat.controller.js';
import { StaffChatController } from './staff-chat.controller.js';
import { StaffChatService } from './staff-chat.service.js';
import { StaffManagerChatController } from './staff-manager-chat.controller.js';
import { TenantChatController } from './tenant-chat.controller.js';
import { TenantChatService } from './tenant-chat.service.js';
import { TenantManagerChatController } from './tenant-manager-chat.controller.js';

@Module({
  imports: [RoomsModule, BuildingsModule, ReportsModule, NotificationsModule, BillingModule, ContractsModule, RequestsModule, MailerModule, AuthModule],
  controllers: [PublicChatController, StaffChatController, TenantChatController, TenantManagerChatController, StaffManagerChatController],
  providers: [
    ChatbotService, StaffChatService, TenantChatService, ManagerChatService, ManagerChatNotices,
    ManagerChatEvents, ManagerChatGateway, anthropicProvider,
  ],
  exports: [ChatbotService, StaffChatService],
})
export class ChatbotModule {}
