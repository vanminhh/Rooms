import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { emailTemplate } from '../mailer/email-templates.js';
import { MailerService } from '../mailer/mailer.service.js';
import { sendWithRetry } from '../mailer/send-mail.js';
import { responsibleStaffIds } from '../notifications/notify.js';
import { viewingBossId } from '../viewings/viewing-reservations.js';

export async function notifyTenantOfReply(
  tx: Prisma.TransactionClient, tenantId: number, conversationId: number, buildingName: string | null, time: Date,
): Promise<void> {
  // A Boss thread may belong to a customer without the tenant portal, so it links to the chat page.
  const link = buildingName === null ? `/tro-chuyen?kenh=quan-ly&c=${conversationId}` : `/thue?chat=${conversationId}`;
  const key = { userId: tenantId, kind: 'CHAT_MESSAGE' as const, link };
  const title = buildingName === null ? 'Tin nhắn mới từ quản lý Rooms' : `Tin nhắn mới từ quản lý tòa ${buildingName}`;
  const data = { title, createdAt: time };
  const updated = await tx.notification.updateMany({ where: { ...key, readAt: null }, data });
  if (updated.count === 0) await tx.notification.create({ data: { ...key, ...data } });
}

@Injectable()
export class ManagerChatNotices {
  private readonly logger = new Logger(ManagerChatNotices.name);

  constructor(private readonly db: PrismaService, private readonly mailer: MailerService) {}

  // CHAT-57, CHAT-62: after commit; mail contains a link and no content from the chat.
  async emailResponsible(buildingId: number | null, conversationId: number, event: string): Promise<void> {
    try {
      const staffId = buildingId === null
        ? await viewingBossId(this.db)
        : (await responsibleStaffIds(this.db, [buildingId])).get(buildingId);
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
