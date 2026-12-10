import { Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Prisma, Role } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { TeamBotService } from '../modules/team-chat/team-bot.service.js';
import { TeamChatEvents } from '../modules/team-chat/team-chat.events.js';
import type { TeamMessageRow } from '../modules/team-chat/team-message-view.js';
import { TaskReminderJob } from './task-reminder.job.js';
import type { ReminderTask } from './task-reminder-text.js';

const TODAY = new Date('2026-12-08T00:00:00Z');
const YESTERDAY = new Date('2026-12-07T00:00:00Z');
const NOW = new Date('2026-12-08T01:00:00Z');
const TITLE = 'Sửa vòi P302';
interface User { id: number; role: Role; isActive: boolean }
interface Task extends ReminderTask { id: number; assigneeId: number; isActive: boolean; doneAt: Date | null }
interface Thread { id: number; kind: 'BOT_DM'; userId: number }
const task = (overrides: Partial<Task> = {}): Task => ({ id: 1, assigneeId: 2, title: TITLE, repeat: 'NONE',
  dueDate: TODAY, createdAt: new Date('2026-12-06T02:00:00Z'), building: { code: 'CG01' }, completions: [], isActive: true, doneAt: null, ...overrides });

function matches(row: unknown, where: unknown): boolean {
  if (where instanceof Date) return row instanceof Date && row.getTime() === where.getTime();
  if (where === null || typeof where !== 'object') return row === where;
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return (value as unknown[]).some(rule => matches(row, rule));
    if (key === 'in') return (value as unknown[]).some(item => matches(row, item));
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}

// Real job, claim helper, bot, membership/thread helper and events. Only the persistence edge is faked.
function fixture(rows: Task[] = [task()]) {
  const users: User[] = [{ id: 1, role: 'BOSS', isActive: true }, { id: 2, role: 'MANAGER', isActive: true },
    { id: 3, role: 'MANAGER', isActive: true }, { id: 4, role: 'MANAGER', isActive: false }, { id: 5, role: 'TENANT', isActive: true }];
  let state = new Map<string, string>();
  let threads: Thread[] = [];
  let messages: TeamMessageRow[] = [];
  let inTransaction = false;
  const trace: string[] = [];
  const db = {
    $executeRaw: vi.fn(async (_sql: TemplateStringsArray, job: string, day: string) => {
      expect(inTransaction).toBe(true); trace.push(`claim:${job}`);
      if (state.get(job) === day) return 0;
      state.set(job, day); return 1;
    }),
    user: { findMany: vi.fn(async ({ where }: { where: unknown }) => {
      expect(inTransaction).toBe(true); trace.push('users');
      return users.filter(user => matches(user, where)).map(user => ({ id: user.id }));
    }) },
    task: { findMany: vi.fn(async ({ where, select }: { where: unknown; select: { completions: { where: unknown } } }) => {
      expect(inTransaction).toBe(true); trace.push('tasks');
      return rows.filter(row => matches(row, where)).sort((a, b) =>
        (a.dueDate === null ? Infinity : a.dueDate.getTime()) - (b.dueDate === null ? Infinity : b.dueDate.getTime()) || a.id - b.id)
        .map(row => ({ ...row, completions: row.completions.filter(completion => matches(completion, select.completions.where)) }));
    }) },
    teamThread: {
      findFirst: vi.fn(async ({ where }: { where: unknown }) => threads.find(row => matches(row, where)) ?? null),
      create: vi.fn(async ({ data }: { data: { kind: 'BOT_DM'; userId: number } }) => {
        expect(inTransaction).toBe(true);
        const row = { ...data, id: threads.length + 100 }; threads.push(row); return { id: row.id };
      }),
    },
    teamMessage: { create: vi.fn(async ({ data }: { data: Prisma.TeamMessageUncheckedCreateInput }) => {
      expect(inTransaction).toBe(true); trace.push('insert');
      const row: TeamMessageRow = { id: messages.length + 1, threadId: data.threadId, kind: data.kind,
        senderId: data.senderId ?? null, sender: null, body: data.body ?? null, imageAssetId: null, imageDeletedAt: null,
        payload: (data.payload as Prisma.JsonValue | undefined) ?? null, proposalState: null, createdAt: new Date() };
      messages.push(row); return row;
    }) },
    $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
      const before = structuredClone({ state, threads, messages });
      inTransaction = true; trace.push('begin');
      try { const result = await work(db); trace.push('commit'); return result; }
      catch (error) {
        state = before.state; threads = before.threads; messages = before.messages; trace.push('rollback'); throw error;
      } finally { inTransaction = false; }
    }),
    // Deliberately no teamGroupMember, auditLog, notification or mail delegate.
  };
  const events = new TeamChatEvents();
  const subscription = events.changes.subscribe(event => {
    expect(inTransaction).toBe(false); expect(trace.at(-1)).toMatch(/^(commit|publish)$/);
    if (event.type === 'message') expect(messages.some(row => row.id === event.message.id)).toBe(true);
    trace.push('publish');
  });
  const bot = new TeamBotService(db as unknown as PrismaService, events);
  const insert = vi.spyOn(bot, 'insertBot'); const publish = vi.spyOn(bot, 'publishMessage');
  return { db, insert, publish, users, rows, trace, subscription, job: new TaskReminderJob(db as unknown as PrismaService, bot),
    messages: () => messages, threads: () => threads, claimed: () => state.get('task_reminders') };
}
const fixtures: ReturnType<typeof fixture>[] = [];
const setup = (rows?: Task[]) => { const item = fixture(rows); fixtures.push(item); return item; };

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => { fixtures.splice(0).forEach(item => item.subscription.unsubscribe()); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('BE-TEAM-09 TaskReminderJob', () => {
  it('TEAM-16: one message per manager with open tasks, none to a manager without', async () => {
    const f = setup(); expect(await f.job.run(TODAY)).toBe(1);
    expect(f.insert).toHaveBeenCalledOnce(); expect(f.publish).toHaveBeenCalledOnce();
    expect(f.threads()).toEqual([{ id: 100, kind: 'BOT_DM', userId: 2 }]);
    expect(f.insert.mock.calls[0]).toEqual([f.db, 100, expect.stringContaining('• Sửa vòi P302 · CG01 · hạn 08/12')]);
    expect(f.messages()[0]).toMatchObject({ kind: 'BOT', senderId: null, payload: null });
    expect(f.trace.indexOf('claim:task_reminders')).toBeLessThan(f.trace.indexOf('users'));
    expect(f.trace.indexOf('users')).toBeLessThan(f.trace.indexOf('tasks'));
    expect(f.trace.indexOf('commit')).toBeLessThan(f.trace.indexOf('publish'));
  });

  it('TEAM-16: second run the same day is ALREADY_RAN, with no additional reads, inserts or publication', async () => {
    const f = setup(); expect(await f.job.run(TODAY)).toBe(1);
    expect(await f.job.run(TODAY)).toBe('ALREADY_RAN');
    expect(f.insert).toHaveBeenCalledOnce(); expect(f.publish).toHaveBeenCalledOnce();
    expect(f.db.user.findMany).toHaveBeenCalledOnce(); expect(f.db.task.findMany).toHaveBeenCalledOnce();
    expect(f.claimed()).toBe('2026-12-08');
  });

  it('TEAM-16/19: Boss and active managers receive their own reminders, including managers outside GROUP', async () => {
    const f = setup([1, 2, 3, 4, 5].map(id => task({ id, assigneeId: id, title: "Task for user " + id })));
    expect(await f.job.run(TODAY)).toBe(3);
    expect(f.threads().map(thread => thread.userId)).toEqual([1, 2, 3]);
    for (const thread of f.threads()) {
      const body = f.messages().find(message => message.threadId === thread.id)?.body;
      expect(body?.match(/Task for user \d+/g)).toEqual(["Task for user " + thread.userId]);
    }
    expect(f.db).not.toHaveProperty('teamGroupMember');
  });

  it('TEAM-16: publishes only after commit; an insert failure rolls back all managers and releases the day for retry', async () => {
    const f = setup([task(), task({ id: 2, assigneeId: 3 })]);
    const create = f.db.teamMessage.create.getMockImplementation()!;
    f.db.teamMessage.create.mockImplementationOnce(create).mockRejectedValueOnce(new Error(TITLE));
    await expect(f.job.run(TODAY)).rejects.toThrow(TITLE);
    expect(f.insert).toHaveBeenCalledTimes(2); expect(f.publish).not.toHaveBeenCalled();
    expect(f.messages()).toHaveLength(0); expect(f.threads()).toHaveLength(0); expect(f.claimed()).toBeUndefined();
    expect(await f.job.run(TODAY)).toBe(2);
    expect(f.messages()).toHaveLength(2); expect(f.publish).toHaveBeenCalledTimes(2); expect(f.claimed()).toBe('2026-12-08');
  });

  it('TEAM-16: no unfinished sections produces zero messages but still claims the day', async () => {
    const f = setup([task({ doneAt: NOW }), task({ id: 2, isActive: false }),
      task({ id: 3, repeat: 'DAILY', dueDate: new Date('2026-12-06') }),
      task({ id: 4, repeat: 'DAILY', completions: [{ onDate: TODAY }, { onDate: YESTERDAY }] })]);
    expect(await f.job.run(TODAY)).toBe(0); expect(f.insert).not.toHaveBeenCalled(); expect(f.publish).not.toHaveBeenCalled();
    expect(await f.job.run(TODAY)).toBe('ALREADY_RAN');
  });

  it('TEAM-16: a DAILY task ending yesterday is still queried for yesterday\'s unfinished work', async () => {
    const f = setup([task({ repeat: 'DAILY', dueDate: YESTERDAY, completions: [{ onDate: new Date('2026-12-06') }] })]);
    expect(await f.job.run(TODAY)).toBe(1);
    expect(f.messages()[0].body).toContain('Hôm qua chưa xong\n• Sửa vòi P302 · CG01 · hạn 07/12 (mỗi ngày)');
    expect(f.messages()[0].body!.split('\n')).not.toContain('Hôm nay');
  });

  it('TEAM-16: a new day gets its own claim and reuses the existing BOT_DM', async () => {
    const f = setup(); await f.job.run(TODAY);
    expect(await f.job.run(new Date('2026-12-09'))).toBe(1);
    expect(f.messages()).toHaveLength(2); expect(f.db.teamThread.create).toHaveBeenCalledOnce();
    expect(f.claimed()).toBe('2026-12-09');
  });

  it('TEAM-16: @Cron is 08:00 Asia/Ho_Chi_Minh with name task-reminders and the job is registered', () => {
    const reflector = new Reflector();
    const method = Object.getOwnPropertyDescriptor(TaskReminderJob.prototype, 'runDaily')?.value as () => Promise<void>;
    expect(reflector.get<Record<string, unknown>>('SCHEDULE_CRON_OPTIONS', method)).toMatchObject({
      cronTime: '0 8 * * *', timeZone: 'Asia/Ho_Chi_Minh', name: 'task-reminders',
    });
    expect(reflector.get<unknown[]>('providers', AppModule)).toContain(TaskReminderJob);
  });

  it('TEAM-16/D-44: bootstrap skips tests and before 08:00; at 08:00 it catches today up only once', async () => {
    const f = setup(); vi.stubEnv('NODE_ENV', 'test'); await f.job.onApplicationBootstrap();
    expect(f.db.$transaction).not.toHaveBeenCalled();
    vi.stubEnv('NODE_ENV', 'production'); vi.setSystemTime(new Date('2026-12-08T00:59:59Z'));
    await f.job.onApplicationBootstrap(); expect(f.db.$transaction).not.toHaveBeenCalled();
    vi.setSystemTime(NOW); await f.job.onApplicationBootstrap(); await f.job.onApplicationBootstrap();
    expect(f.messages()).toHaveLength(1); expect(f.claimed()).toBe('2026-12-08');
  });

  it('TEAM-17: cron/start-up failures warn without exposing task titles or the database error', async () => {
    const f = setup(); const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    f.db.$executeRaw.mockRejectedValueOnce(new Error(TITLE));
    await expect(f.job.runDaily()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith('Task reminders pending for the next start');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TITLE); expect(f.publish).not.toHaveBeenCalled();
  });
});
