import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Role } from '@prisma/client';
import { addDays, hanoiMinutesOfDay, todayHanoi } from '../common/date/today.js';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { TeamBotService } from '../modules/team-chat/team-bot.service.js';
import { botThreadId, TEAM_MEMBER_WHERE } from '../modules/team-chat/team-membership.js';
import type { TeamMessageRow } from '../modules/team-chat/team-message-view.js';
import { claimDailyRun } from './job-state.js';
import { reminderSections, taskReminderBody } from './task-reminder-text.js';

const logger = new Logger('TaskReminderJob');

@Injectable()
export class TaskReminderJob implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService, private readonly bot: TeamBotService) {}

  @Cron('0 8 * * *', { name: 'task-reminders', timeZone: 'Asia/Ho_Chi_Minh' })
  async runDaily(): Promise<void> { await this.runSafely(); }

  // D-44: catch up today's missed 08:00 once on start-up; never resend earlier days (TEAM-16).
  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    if (hanoiMinutesOfDay() >= 8 * 60) await this.runSafely();
  }

  private async runSafely(): Promise<void> {
    try { await this.run(); }
    catch { logger.warn('Task reminders pending for the next start'); }
  }

  async run(today = todayHanoi()): Promise<'ALREADY_RAN' | number> {
    const rows = await this.prisma.$transaction(async tx => {
      if (!await claimDailyRun(tx, 'task_reminders', today)) return null;
      const yesterday = addDays(today, -1);
      const managers = await tx.user.findMany({
        where: { ...TEAM_MEMBER_WHERE, role: Role.MANAGER }, select: { id: true }, orderBy: { id: 'asc' },
      });
      const tasks = await tx.task.findMany({
        where: { isActive: true, assigneeId: { in: managers.map(manager => manager.id) }, OR: [
          { repeat: 'DAILY', OR: [{ dueDate: null }, { dueDate: { gte: yesterday } }] }, { repeat: 'NONE', doneAt: null },
        ] },
        select: { assigneeId: true, title: true, repeat: true, dueDate: true, createdAt: true,
          building: { select: { code: true } },
          completions: { where: { onDate: { in: [yesterday, today] } }, select: { onDate: true } } },
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      });
      const posted: TeamMessageRow[] = [];
      for (const manager of managers) {
        const body = taskReminderBody(reminderSections(tasks.filter(task => task.assigneeId === manager.id), today));
        // No replyTo: a morning reminder is not an answer and must stay out of conversation context.
        if (body !== null) posted.push(await this.bot.insertBot(tx, await botThreadId(tx, manager.id), body));
      }
      return posted;
    });
    if (rows === null) return 'ALREADY_RAN';
    for (const row of rows) this.bot.publishMessage(row);
    return rows.length;
  }
}
