import type { PrismaService } from '../common/prisma/prisma.service.js';
import type { TeamBotService } from '../modules/team-chat/team-bot.service.js';
import { InquiryAssignmentReminderJob } from './inquiry-assignment-reminder.job.js';

describe('INQ-04: group reminder for an unassigned inquiry', () => {
  const now = new Date('2026-12-09T15:00:00Z');
  function setup() {
    const query = vi.fn().mockResolvedValueOnce([{ acquired: true }]).mockResolvedValueOnce([{ id: 42, recipientId: 1 }]);
    const tx = { $queryRaw: query, teamThread: { findFirst: async () => ({ id: 7 }) } };
    let committed = false;
    const db = { $transaction: async (work: (client: typeof tx) => Promise<unknown>) => {
      const result = await work(tx); committed = true; return result;
    } };
    const bot = { insertBot: vi.fn().mockResolvedValue({ id: 88 }), publishMessage: vi.fn(() => expect(committed).toBe(true)) };
    return { query, tx, bot, job: new InquiryAssignmentReminderJob(db as unknown as PrismaService, bot as unknown as TeamBotService) };
  }
  it('INQ-04: selects waiting unlinked requests at the two-hour cutoff and publishes the persisted receipt', async () => {
    const { query, tx, bot, job } = setup();
    expect(await job.run(now)).toBe(1);
    const [sql, cutoff] = query.mock.calls[1] as [TemplateStringsArray, Date];
    expect(cutoff.toISOString()).toBe('2026-12-09T13:00:00.000Z');
    expect(sql.join('?')).toContain("i.status = 'PENDING' AND i.task_id IS NULL AND i.created_at <= ?");
    expect(sql.join('?')).toContain("NOT EXISTS");
    expect(bot.insertBot).toHaveBeenCalledWith(tx, 7, expect.stringContaining('#42'),
      { type: 'inquiry_assignment_reminder', inquiryId: 42, recipientId: 1 });
    expect(bot.publishMessage).toHaveBeenCalledOnce();
    query.mockResolvedValueOnce([{ acquired: true }]).mockResolvedValueOnce([]);
    expect(await job.run(now)).toBe(0);
    expect(bot.insertBot).toHaveBeenCalledOnce();
  });

  it('INQ-04: publish nothing when the insert fails or another worker owns the job lock', async () => {
    const { query, bot, job } = setup();
    bot.insertBot.mockRejectedValueOnce(new Error('temporary'));
    await expect(job.run(now)).rejects.toThrow('temporary');
    query.mockResolvedValueOnce([{ acquired: false }]);
    expect(await job.run(now)).toBe(0);
    expect(bot.publishMessage).not.toHaveBeenCalled();
  });
});
