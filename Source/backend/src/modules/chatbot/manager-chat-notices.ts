import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { emailTemplate } from '../mailer/email-templates.js';
import { MailerService } from '../mailer/mailer.service.js';
import { sendWithRetry } from '../mailer/send-mail.js';
import { responsibleStaffIds } from '../notifications/notify.js';

export async function notifyTenantOfReply(
  tx: Prisma.TransactionClient, tenantId: number, conversationId: number, buildingName: string, time: Date,
): Promise<void> {
  const key = { userId: tenantId, kind: 'CHAT_MESSAGE' as const, link: `/thue?chat=${conversationId}` };
  const data = { title: `Tin nhắn mới từ quản lý tòa ${buildingName}`, createdAt: time };
  const updated = await tx.notification.updateMany({ where: { ...key, readAt: null }, data });
  if (updated.count === 0) await tx.notification.create({ data: { ...key, ...data } });
}

@Injectable()
export class ManagerChatNotices {
  private readonly logger = new Logger(ManagerChatNotices.name);

  constructor(private readonly db: PrismaService, private readonly mailer: MailerService) {}

  // CHAT-57, CHAT-62: after commit; mail contains a link and no content from the chat.
  async emailResponsible(buildingId: number, conversationId: number, event: string): Promise<void> {
    try {
      const staffId = (await responsibleStaffIds(this.db, [buildingId])).get(buildingId);
      if (!staffId) return;
      const recipient = await this.db.user.findUnique({ where: { id: staffId }, select: { email: true } });
      if (!recipient?.email) return;
      const url = new URL(`/ql/tin-nhan?c=${conversationId}`, process.env.APP_URL).toString();
      const template = await emailTemplate(this.db, 'managerChat', 'vi', { url });
      await sendWithRetry(this.mailer, { to: recipient.email, ...template }, `manager-chat/${conversationId}/${event}`);
    } catch {
      this.logger.warn('CHAT-57: manager chat email failed');
    }
  }
}
