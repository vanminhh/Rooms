import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { StaffRequestsController, TenantRequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';
import { CloseIncidentsJob } from '../../jobs/close-incidents.job.js';
import { BankModule } from '../bank/bank.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { ContractsModule } from '../contracts/contracts.module.js';
import { PublicServiceInquiriesController, StaffServiceInquiriesController } from './service-inquiries.controller.js';
import { ServiceInquiriesService } from './service-inquiries.service.js';
import { TeamChatEventsModule } from '../team-chat/team-chat-events.module.js';
import { PublicInquiriesController, StaffInquiriesController } from './public-inquiries.controller.js';
import { PublicInquiriesService } from './public-inquiries.service.js';

@Module({
  imports: [AuditModule, BankModule, BillingModule, ContractsModule, TeamChatEventsModule],
  controllers: [StaffRequestsController, TenantRequestsController, PublicServiceInquiriesController,
    StaffServiceInquiriesController, PublicInquiriesController, StaffInquiriesController],
  providers: [RequestsService, CloseIncidentsJob, ServiceInquiriesService, PublicInquiriesService],
  exports: [RequestsService],
})
export class RequestsModule {}
