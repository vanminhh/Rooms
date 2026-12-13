import { Test } from '@nestjs/testing';
import { PrismaService } from './prisma.service.js';
import { PrismaModule } from './prisma.module.js';
import { AppModule } from '../../app.module.js';
import { HealthController } from '../../health.controller.js';
import { ChatPurgeJob } from '../../jobs/chat-purge.job.js';
import { TeamPhotoPurgeJob } from '../../jobs/team-photo-purge.job.js';
import { BuildingCleanupJob } from '../../jobs/building-cleanup.job.js';
import { TaskReminderJob } from '../../jobs/task-reminder.job.js';
import { InquiryAssignmentReminderJob } from '../../jobs/inquiry-assignment-reminder.job.js';
import { AuthModule } from '../../modules/auth/auth.module.js';
import { SettingsModule } from '../../modules/settings/settings.module.js';
import { FilesModule } from '../../modules/files/files.module.js';
import { BuildingsModule } from '../../modules/buildings/buildings.module.js';
import { RoomsModule } from '../../modules/rooms/rooms.module.js';
import { PricingModule } from '../../modules/pricing/pricing.module.js';
import { ViewingsModule } from '../../modules/viewings/viewings.module.js';
import { NotificationsModule } from '../../modules/notifications/notifications.module.js';
import { ContractsModule } from '../../modules/contracts/contracts.module.js';
import { BillingModule } from '../../modules/billing/billing.module.js';
import { MetersModule } from '../../modules/meters/meters.module.js';
import { RequestsModule } from '../../modules/requests/requests.module.js';
import { ReportsModule } from '../../modules/reports/reports.module.js';
import { ChatbotModule } from '../../modules/chatbot/chatbot.module.js';
import { TeamChatModule } from '../../modules/team-chat/team-chat.module.js';
import { TeamChatController } from '../../modules/team-chat/team-chat.controller.js';
import { TasksController } from '../../modules/team-chat/tasks.controller.js';
import { BankModule } from '../../modules/bank/bank.module.js';

// The real PrismaService is built from the generated client (it does not connect
// until the first query). Only the DB edge ($disconnect) is replaced with a spy.
describe('BE-LOGIN-05: PrismaService', () => {
  it('BE-LOGIN-05: onModuleDestroy calls $disconnect exactly once and awaits it', async () => {
    const service = new PrismaService();
    let finished = false;
    const spy = vi.spyOn(service, '$disconnect').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      finished = true;
    });
    await service.onModuleDestroy();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(finished).toBe(true);
  });
  it('BE-LOGIN-05: onModuleDestroy rejects when $disconnect fails (error is not swallowed)', async () => {
    const service = new PrismaService();
    vi.spyOn(service, '$disconnect').mockRejectedValue(new Error('boom'));
    await expect(service.onModuleDestroy()).rejects.toThrow('boom');
  });
  it('BE-LOGIN-05: lazy connection, there is no onModuleInit / $connect on boot', () => {
    expect((PrismaService.prototype as unknown as Record<string, unknown>).onModuleInit).toBeUndefined();
  });
  it('BE-LOGIN-05: is a real PrismaClient (has model delegates and $disconnect)', () => {
    const service = new PrismaService();
    expect(typeof service.$disconnect).toBe('function');
    expect(typeof service.user.findFirst).toBe('function');
  });
  it('BE-LOGIN-05: PrismaModule is global and exports PrismaService', () => {
    expect(Reflect.getMetadata('__module:global__', PrismaModule)).toBe(true);
    expect(Reflect.getMetadata('exports', PrismaModule)).toEqual([PrismaService]);
    expect(Reflect.getMetadata('providers', PrismaModule)).toEqual([PrismaService]);
  });
  it('BE-P3-05/16, BE-P4-06, BE-P4-25, DEP-10, CHAT-56, TEAM-16/18: AppModule registers feature modules, health and background jobs', () => {
    // ScheduleModule (cron) is registered only outside tests.
    expect(Reflect.getMetadata('imports', AppModule)).toEqual([
      PrismaModule, AuthModule, SettingsModule, FilesModule, BuildingsModule,
      RoomsModule, PricingModule, ViewingsModule, NotificationsModule, ContractsModule, BillingModule, MetersModule, BankModule, RequestsModule, ReportsModule, ChatbotModule, TeamChatModule,
    ]);
    expect(Reflect.getMetadata('controllers', AppModule)).toEqual([HealthController]);
    expect(Reflect.getMetadata('controllers', TeamChatModule)).toEqual([TeamChatController, TasksController]);
    expect(Reflect.getMetadata('providers', AppModule)).toEqual([ChatPurgeJob, TeamPhotoPurgeJob, BuildingCleanupJob, TaskReminderJob, InquiryAssignmentReminderJob]);
  });
  it('BE-LOGIN-05: AppModule compiles and closes without a DB; shutdown disconnects once', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const prisma = moduleRef.get(PrismaService);
    const spy = vi.spyOn(prisma, '$disconnect').mockResolvedValue();
    await moduleRef.init();
    expect(spy).not.toHaveBeenCalled();
    await moduleRef.close();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
