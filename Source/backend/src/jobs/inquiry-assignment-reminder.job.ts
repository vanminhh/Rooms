import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { TeamBotService } from '../modules/team-chat/team-bot.service.js';
import { groupThreadId } from '../modules/team-chat/team-membership.js';
import type { TeamMessageRow } from '../modules/team-chat/team-message-view.js';

@Injectable()
export class InquiryAssignmentReminderJob {
  private readonly logger = new Logger(InquiryAssignmentReminderJob.name);
  constructor(private readonly db: PrismaService, private readonly bot: TeamBotService) {}

  @Cron('* * * * *', { name: 'inquiry-assignment-reminder', waitForCompletion: true })
  async tick() {
    try { await this.run(); }
    catch { this.logger.warn('Inquiry assignment reminders pending'); }
  }

  async run(now = new Date()) {
    const cutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const rows = await this.db.$transaction(async tx => {
      const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('rooms.jobs'), hashtext('inquiry-assignment-reminder')) AS acquired`;
      if (!lock.acquired) return [];
      const waiting = await tx.$queryRaw<{ id: number; recipientId: number }[]>`
        SELECT i.id, i.recipient_id AS "recipientId"
        FROM public_inquiries i
        WHERE i.status = 'PENDING' AND i.task_id IS NULL AND i.created_at <= ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM team_messages m WHERE m.kind = 'BOT'
            AND m.payload @> jsonb_build_object('type', 'inquiry_assignment_reminder', 'inquiryId', i.id))
        ORDER BY i.created_at, i.id LIMIT 20 FOR UPDATE OF i SKIP LOCKED`;
      const posted: TeamMessageRow[] = [];
      if (waiting.length) {
        const threadId = await groupThreadId(tx);
        for (const inquiry of waiting) {
          posted.push(await this.bot.insertBot(tx, threadId, `Yêu cầu #${inquiry.id} đã chờ ít nhất 2 giờ và chưa được giao việc.`,
            { type: 'inquiry_assignment_reminder', inquiryId: inquiry.id, recipientId: inquiry.recipientId }));
        }
      }
      return posted;
    }, { isolationLevel: 'ReadCommitted' });
    for (const row of rows) this.bot.publishMessage(row);
    return rows.length;
  }
}
