import { Logger } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool.js';
import type { Prisma, Task, TaskCompletion } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { BuildingContactService } from '../buildings/building-contact.service.js';
import { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import { ChatbotService } from '../chatbot/chatbot.service.js';
import type { StaffChatService } from '../chatbot/staff-chat.service.js';
import { PublicRoomsService } from '../rooms/public-rooms.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { TeamAssistantService } from './team-assistant.service.js';
import { TasksService } from './tasks.service.js';
import { TeamBotService } from './team-bot.service.js';
import { teamBotTools } from './team-bot-tools.js';
import { TeamChatEvents, type TeamChatEvent } from './team-chat.events.js';
import type { TeamMember } from './team-membership.js';
import type { TeamMessageRow } from './team-message-view.js';

const BOSS = 1;
const MANAGER = 2;
const OTHER = 3;
const GROUP = 100;
const REPLY_TO = 999;
const NOW = new Date('2026-12-31T16:59:00Z');
const TITLE = 'Sửa vòi P302';
const OUT_OF_SCOPE = 'Không có dữ liệu trong phạm vi của người gửi.';
const INVALID = 'Dữ liệu việc không hợp lệ. Vui lòng kiểm tra lại hoặc làm ở trang Việc.';
const CONFLICT = 'Việc đã thay đổi trạng thái. Vui lòng tìm lại việc trước khi thao tác.';

interface UserRow extends TeamMember { isActive: boolean; phone: string; email: string }
interface BuildingRow { id: number; code: string; managerId: number | null; isActive: boolean }
type TaskInclude = { completions: { where: { onDate: Date } } };

function matches(row: unknown, predicate: unknown): boolean {
  if (predicate === undefined) return true;
  if (predicate instanceof Date) return row instanceof Date && row.getTime() === predicate.getTime();
  if (predicate === null || typeof predicate !== 'object') return row === predicate;
  return Object.entries(predicate).every(([key, value]) => {
    if (key === 'in') return (value as unknown[]).includes(row);
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    if (key === 'lt') return typeof row === 'number' && typeof value === 'number' && row < value;
    if (key === 'gt') return typeof row === 'number' && typeof value === 'number' && row > value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}

// Persistence only is faked: the real tools, DTO validation, task service, bot and event bus run together.
function fixture(senderId = BOSS) {
  const users = new Map<number, UserRow>(([
    [BOSS, 'BOSS', 'Boss', true], [MANAGER, 'MANAGER', 'Quản lý Cầu Giấy', true],
    [OTHER, 'MANAGER', 'Quản lý Đống Đa', true], [4, 'TENANT', 'Khách thuê', true], [5, 'MANAGER', 'Quản lý đã khóa', false],
  ] as const).map(([id, role, fullName, isActive]) => [id, { id, role, fullName, isActive, phone: '0900000000', email: 'private@example.test' }]));
  const buildings: BuildingRow[] = [
    { id: 10, code: 'CG01', managerId: MANAGER, isActive: true },
    { id: 20, code: 'DD01', managerId: OTHER, isActive: true },
    { id: 30, code: 'OLD01', managerId: MANAGER, isActive: false },
  ];
  let rows: Task[] = [];
  let completions: TaskCompletion[] = [];
  let messages: TeamMessageRow[] = [];
  let inTransaction = false;
  let failCommit = false;
  const trace: string[] = [];
  const events: TeamChatEvent[] = [];

  function seed(overrides: Partial<Task> = {}): Task {
    const row: Task = { id: rows.length + 1, title: TITLE, assigneeId: MANAGER, createdById: BOSS,
      buildingId: 10, repeat: 'NONE', dueDate: null, doneAt: null, isActive: true, sourceMessageId: null,
      createdAt: new Date(), updatedAt: new Date(), ...overrides };
    rows.push(row);
    return row;
  }
  function project(row: Task, include: TaskInclude) {
    const user = users.get(row.assigneeId)!;
    const building = buildings.find(b => b.id === row.buildingId);
    return { ...row, assignee: { fullName: user.fullName, isActive: user.isActive, role: user.role },
      building: building ? { code: building.code } : null,
      completions: completions.filter(c => c.taskId === row.id && matches(c, include.completions.where)) };
  }
  function lock(sql: TemplateStringsArray, id?: number) {
    expect(inTransaction).toBe(true);
    const text = sql.join('');
    if (text.includes('rooms.settings')) return [];
    if (text.includes('pg_advisory_xact_lock_shared')) { trace.push('mapping'); return []; }
    if (text.includes('FROM tasks')) { trace.push(`task:${id}`); return rows.filter(row => row.id === id).map(row => ({ id: row.id })); }
    trace.push(`user:${id}`);
    return users.has(id!) ? [{ id }] : [];
  }
  const db = {
    setting: { findUnique: vi.fn(async () => null) },
    buildingSetting: { findUnique: vi.fn(async () => null) },
    user: { findFirst: vi.fn(async ({ where }: { where: unknown }) => {
      expect(inTransaction).toBe(true); trace.push('member');
      return [...users.values()].find(user => matches(user, where)) ?? null;
    }) },
    building: { findFirst: vi.fn(async ({ where }: { where: unknown }) => {
      expect(inTransaction).toBe(true);
      return buildings.find(building => matches(building, where)) ?? null;
    }) },
    task: {
      create: vi.fn(async ({ data, include }: { data: Prisma.TaskUncheckedCreateInput; include: TaskInclude }) => {
        expect(inTransaction).toBe(true); trace.push('task:create');
        const dueDate = data.dueDate == null ? null : new Date(data.dueDate instanceof Date ? data.dueDate.getTime() : data.dueDate);
        return project(seed({ title: data.title, assigneeId: data.assigneeId, createdById: data.createdById,
          buildingId: data.buildingId ?? null, repeat: data.repeat, dueDate }), include);
      }),
      findUnique: vi.fn(async ({ where, include }: { where: { id: number }; include: TaskInclude }) => {
        expect(inTransaction).toBe(true);
        const row = rows.find(task => task.id === where.id);
        return row ? project(row, include) : null;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: unknown; data: Prisma.TaskUncheckedUpdateManyInput }) => {
        expect(inTransaction).toBe(true); trace.push('task:update');
        const found = rows.filter(row => matches(row, where));
        for (const row of found) Object.assign(row, data, { updatedAt: new Date() });
        return { count: found.length };
      }),
    },
    taskCompletion: { create: vi.fn(async ({ data }: { data: { taskId: number; onDate: Date } }) => {
      expect(inTransaction).toBe(true); trace.push('completion:create');
      if (completions.some(row => row.taskId === data.taskId && row.onDate.getTime() === data.onDate.getTime())) {
        throw Object.assign(new Error('Duplicate completion'), { code: 'P2002' });
      }
      const row = { ...data, createdAt: new Date() }; completions.push(row); return row;
    }) },
    teamGroupMember: { findFirst: vi.fn(async ({ where }: { where: { userId: number; isActive: boolean } }) => {
      const user = users.get(where.userId);
      return user?.role === 'MANAGER' && user.isActive && where.isActive ? { userId: user.id, isActive: true } : null;
    }) },
    teamThread: { findFirst: vi.fn(async () => ({ id: GROUP })) },
    teamMessage: {
      findMany: vi.fn(async ({ where, take, orderBy }: { where: unknown; take?: number; orderBy: { id: 'asc' | 'desc' } }) =>
        messages.filter(row => matches(row, where)).sort((a, b) => orderBy.id === 'asc' ? a.id - b.id : b.id - a.id).slice(0, take)),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => {
        const row = messages.find(message => message.id === where.id);
        return row ? { ...row, thread: { kind: 'GROUP' } } : null;
      }),
      create: vi.fn(async ({ data }: { data: Prisma.TeamMessageUncheckedCreateInput }) => {
        expect(inTransaction).toBe(true); trace.push('message:create');
        const row: TeamMessageRow = { id: messages.length + 1, threadId: data.threadId, kind: data.kind,
          senderId: data.senderId ?? null, body: data.body ?? null,
          payload: (data.payload as Prisma.JsonValue | undefined) ?? null, proposalState: data.proposalState ?? null,
          imageAssetId: null, imageDeletedAt: null, createdAt: new Date(), sender: null };
        messages.push(row); return row;
      }),
    },
    $queryRaw: vi.fn(lock),
    $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
      expect(inTransaction).toBe(false);
      const before = structuredClone({ rows, completions, messages });
      inTransaction = true; trace.push('begin');
      try {
        const result = await work(db);
        if (failCommit) { failCommit = false; throw new Error('commit failed'); }
        trace.push('commit'); return result;
      } catch (error) {
        rows = before.rows; completions = before.completions; messages = before.messages;
        trace.push('rollback'); throw error;
      } finally { inTransaction = false; }
    }),
    // A-48: there is no auditLog delegate; any audit write would fail.
  };
  const prisma = db as unknown as PrismaService;
  const bus = new TeamChatEvents();
  const subscription = bus.changes.subscribe(event => {
    expect(inTransaction).toBe(false); expect(trace.at(-1)).toBe('commit');
    events.push(event); trace.push('publish');
  });
  const bot = new TeamBotService(prisma, bus);
  const service = new TasksService(prisma, bot);
  const sender = users.get(senderId)!;
  const member: TeamMember = { id: sender.id, fullName: sender.fullName, role: sender.role };
  const tools = teamBotTools(prisma, member, { tasks: service, bot, replyTo: REPLY_TO });
  async function run(name: string, input: unknown) {
    const tool = tools.find(tool => tool.name === name)!;
    return tool.run(input);
  }
  return { db, prisma, bot, service, member, users, buildings, seed, run, tools, trace, events, subscription,
    rows: () => rows, completions: () => completions, messages: () => messages, failNextCommit: () => { failCommit = true; } };
}

const fixtures: ReturnType<typeof fixture>[] = [];
const setup = (senderId = BOSS) => { const item = fixture(senderId); fixtures.push(item); return item; };
const proposalInput = { assigneeId: MANAGER, title: TITLE, repeat: 'DAILY', buildingId: 10, dueDate: '2026-12-31' };
const logged: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); logged.length = 0;
  for (const level of ['warn', 'error'] as const) vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => { logged.push(JSON.stringify(args)); });
});
afterEach(() => {
  fixtures.splice(0).forEach(item => item.subscription.unsubscribe());
  vi.useRealTimers(); vi.restoreAllMocks();
});

describe('BE-TEAM-06 part B proposals', () => {
  it('TEAM-09/10/17/A-48: proposes one validated CREATE card, creates no task and publishes once after commit', async () => {
    const f = setup();
    const result = await f.run('propose_task', { ...proposalInput, title: `  ${TITLE}  ` });
    expect(typeof result).toBe('string');
    expect(JSON.parse(result as string)).toMatchObject({ proposalId: 1, status: 'PENDING' });
    expect(f.rows()).toHaveLength(0); expect(f.db.task.create).not.toHaveBeenCalled();
    expect(f.messages()).toHaveLength(1);
    expect(f.messages()[0]).toMatchObject({ kind: 'TASK_PROPOSAL', senderId: null, proposalState: 'PENDING', imageAssetId: null,
      payload: { type: 'proposal', action: 'CREATE', senderId: BOSS, replyTo: REPLY_TO, assigneeId: MANAGER, assigneeName: 'Quản lý Cầu Giấy',
        title: TITLE, repeat: 'DAILY', buildingId: 10, buildingCode: 'CG01', dueDate: '2026-12-31' },
      body: 'Đề xuất giao việc\nGiao cho: @Quản lý Cầu Giấy\nTòa: CG01\nViệc: Sửa vòi P302\nLặp lại: Hằng ngày\nHạn: 31/12/2026' });
    expect(f.events).toHaveLength(1); expect(f.trace.at(-2)).toBe('commit'); expect(f.trace.at(-1)).toBe('publish');
    expect(JSON.stringify(f.messages())).not.toContain('private@example.test');
    expect(JSON.stringify(f.messages())).not.toContain('0900000000'); expect(logged.join('\n')).not.toContain(TITLE);
  });

  it.each([BOSS, MANAGER])('TEAM-11: member %s may propose a task for themself', async id => {
    const f = setup(id);
    await f.run('propose_task', { assigneeId: id, title: 'A', repeat: 'NONE' });
    expect(f.messages()).toHaveLength(1); expect(f.rows()).toHaveLength(0);
    expect(f.messages()[0].body).toBe(`Đề xuất giao việc\nGiao cho: @${id === BOSS ? 'Boss' : 'Quản lý Cầu Giấy'}\nViệc: A\nLặp lại: Một lần\nHạn: Không có`);
  });

  it('TEAM-11: a manager cannot propose work for somebody else', async () => {
    const f = setup(MANAGER);
    expect(await f.run('propose_task', { ...proposalInput, assigneeId: OTHER })).toBe(OUT_OF_SCOPE);
    expect(f.messages()).toHaveLength(0); expect(f.rows()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });

  it.each([4, 5, 999])('TEAM-11: ineligible assignee %s never gets a proposal', async assigneeId => {
    const f = setup();
    expect(await f.run('propose_task', { ...proposalInput, assigneeId })).toBe(OUT_OF_SCOPE);
    expect(f.messages()).toHaveLength(0); expect(f.rows()).toHaveLength(0);
  });

  it.each([
    { title: '' }, { title: '  ' }, { title: 'a'.repeat(201) }, { title: `A${String.fromCharCode(0)}` },
    { dueDate: '2026-12-30' }, { dueDate: '2026-02-30' }, { dueDate: '2026-12-31T00:00:00Z' },
    { buildingId: 30 }, { buildingId: 20 }, { buildingId: 999 }, { buildingId: null }, { dueDate: null },
    { repeat: 'WEEKLY' }, { assigneeId: 0 }, { assigneeId: '2' },
    { senderId: BOSS }, { unexpected: true },
  ])('TEAM-09/12: invalid create arguments write nothing (%j)', async patch => {
    const f = setup();
    expect(await f.run('propose_task', { ...proposalInput, ...patch })).toBe(INVALID);
    expect(f.messages()).toHaveLength(0); expect(f.rows()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });

  it.each([1, 200])('TEAM-12: accepts a title of %s characters', async length => {
    const f = setup();
    await f.run('propose_task', { ...proposalInput, title: 'a'.repeat(length) });
    expect(f.messages()).toHaveLength(1);
  });

  it('TEAM-01/09: tools re-read the actor and never trust the captured role or active flag', async () => {
    const f = setup();
    f.users.get(BOSS)!.role = 'MANAGER';
    expect(await f.run('propose_task', proposalInput)).toBe(OUT_OF_SCOPE);
    f.users.get(BOSS)!.isActive = false;
    expect(await f.run('propose_task', { ...proposalInput, assigneeId: BOSS })).toBe(OUT_OF_SCOPE);
    expect(f.messages()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });

  it('TEAM-04/09: a failed commit rolls back the proposal and publishes nothing', async () => {
    const f = setup(); f.failNextCommit();
    expect(await f.run('propose_task', proposalInput)).toBe('Không tìm được dữ liệu việc. Vui lòng thử lại hoặc xem trang Việc.');
    expect(f.messages()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });

  it('TEAM-09/10/13: a CHANGE card carries old/new fields and only the requested patch, without editing the task', async () => {
    const f = setup(); const current = f.seed({ dueDate: new Date('2026-12-31') });
    await f.run('propose_task_change', { taskId: current.id, title: 'Sửa cửa P302', buildingId: null, dueDate: null });
    expect(f.messages()).toHaveLength(1); expect(f.events).toHaveLength(1);
    expect(f.messages()[0]).toMatchObject({ kind: 'TASK_PROPOSAL', proposalState: 'PENDING',
      payload: { type: 'proposal', action: 'CHANGE', senderId: BOSS, replyTo: REPLY_TO, taskId: current.id, title: 'Sửa cửa P302',
        buildingId: null, buildingCode: null, dueDate: null, changes: { title: 'Sửa cửa P302', buildingId: null, dueDate: null },
        before: { title: TITLE, buildingId: 10, buildingCode: 'CG01', dueDate: '2026-12-31' } },
      body: 'Đề xuất sửa việc\nGiao cho: @Quản lý Cầu Giấy\nViệc: Sửa vòi P302 → Sửa cửa P302\nTòa: CG01 → Không có\nHạn: 31/12/2026 → Không có' });
    expect(f.rows()[0]).toEqual(current); expect(f.db.task.updateMany).not.toHaveBeenCalled();
    expect(f.trace.slice(0, 5)).toEqual(['begin', 'mapping', `user:${BOSS}`, 'member', `task:${current.id}`]);
  });

  it('TEAM-09/10/13: a stop proposal leaves the task active until confirmation', async () => {
    const f = setup(MANAGER); const current = f.seed({ createdById: MANAGER });
    await f.run('propose_task_change', { taskId: current.id, stop: true });
    expect(f.messages()[0]).toMatchObject({ payload: { action: 'CHANGE', stop: true, changes: {} },
      body: 'Đề xuất dừng việc\nGiao cho: @Quản lý Cầu Giấy\nDừng việc: Sửa vòi P302' });
    expect(f.rows()[0].isActive).toBe(true); expect(f.db.task.updateMany).not.toHaveBeenCalled();
  });

  it('TEAM-13: assignee without creator rights cannot propose a change, but the creator can', async () => {
    const f = setup(MANAGER); const own = f.seed();
    expect(await f.run('propose_task_change', { taskId: own.id, title: 'Khác' })).toBe(OUT_OF_SCOPE);
    const created = f.seed({ createdById: MANAGER, assigneeId: OTHER, buildingId: 20 });
    await f.run('propose_task_change', { taskId: created.id, title: 'Khác' });
    expect(f.messages()).toHaveLength(1); expect(f.rows()[1].title).toBe(TITLE);
  });

  it.each(['hidden', 'missing', 'stopped'])('TEAM-13: rejects a %s change target without writing a proposal', async kind => {
    const f = setup(MANAGER); const current = f.seed({ assigneeId: OTHER, createdById: OTHER, isActive: kind !== 'stopped' });
    if (kind === 'stopped') current.createdById = MANAGER;
    expect(await f.run('propose_task_change', { taskId: kind === 'missing' ? 999 : current.id, title: 'Khác' }))
      .toBe(kind === 'stopped' ? CONFLICT : OUT_OF_SCOPE);
    expect(f.messages()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });

  it.each([
    {}, { assigneeId: OTHER }, { repeat: 'DAILY' }, { title: '' }, { title: null }, { title: 'a'.repeat(201) },
    { title: `A${String.fromCharCode(0)}` }, { dueDate: '2026-12-30' }, { dueDate: '2026-02-30' },
    { buildingId: 20 }, { buildingId: 30 }, { buildingId: 999 },
    { stop: true, title: 'Khác' }, { stop: false }, { stop: null }, { extra: true },
  ])('TEAM-09/12/13: invalid change arguments write nothing (%j)', async patch => {
    const f = setup(); const current = f.seed();
    expect(await f.run('propose_task_change', { taskId: current.id, ...patch })).toBe(INVALID);
    expect(f.messages()).toHaveLength(0); expect(f.db.task.updateMany).not.toHaveBeenCalled();
  });
});

describe('BE-TEAM-06 part B immediate completion', () => {
  it.each([MANAGER, BOSS])('TEAM-09/13/A-48: member %s completes NONE through the real service and posts one task_done line', async sender => {
    const f = setup(sender); const current = f.seed();
    const done = vi.spyOn(f.service, 'markDone');
    expect(JSON.parse(await f.run('mark_task_done', { taskId: current.id }) as string)).toEqual({ taskId: current.id, done: true, groupPosted: true });
    expect(done).toHaveBeenCalledExactlyOnceWith(f.member, current.id, 'BOT', undefined);
    expect(f.rows()[0].doneAt).toEqual(NOW); expect(f.messages()).toHaveLength(1); expect(f.events).toHaveLength(1);
    expect(f.messages()[0]).toMatchObject({ kind: 'BOT', senderId: null, proposalState: null,
      body: 'Đã xong: Sửa vòi P302 (@Quản lý Cầu Giấy)',
      payload: { type: 'task_done', taskId: current.id, title: TITLE, reportedById: sender, replyTo: REPLY_TO,
        assigneeId: MANAGER, assigneeName: 'Quản lý Cầu Giấy', onDate: null } });
    expect(f.trace).toEqual(['begin', 'member', 'commit',
      'begin', 'mapping', `user:${sender}`, 'member', `task:${current.id}`, 'task:update', 'commit',
      'begin', 'message:create', 'commit', 'publish']);
    expect(await f.run('mark_task_done', { taskId: current.id })).toBe(CONFLICT); expect(f.messages()).toHaveLength(1);
  });

  it('TEAM-09/13: DAILY completes today once and includes that date in the undo payload', async () => {
    const f = setup(MANAGER); const current = f.seed({ repeat: 'DAILY', dueDate: new Date('2026-12-31') });
    await f.run('mark_task_done', { taskId: current.id });
    expect(f.completions()).toMatchObject([{ taskId: current.id, onDate: new Date('2026-12-31') }]);
    expect(f.messages()[0].payload).toMatchObject({ type: 'task_done', reportedById: MANAGER, assigneeId: MANAGER, onDate: '2026-12-31' });
    expect(await f.run('mark_task_done', { taskId: current.id })).toBe(CONFLICT);
    expect(f.completions()).toHaveLength(1); expect(f.messages()).toHaveLength(1);
  });

  it('TEAM-09/13: computes DAILY day after a task-lock wait across Hanoi midnight', async () => {
    const f = setup(MANAGER); const current = f.seed({ repeat: 'DAILY' });
    const lock = f.db.$queryRaw.getMockImplementation()!;
    f.db.$queryRaw.mockImplementation((sql, id) => {
      const rows = lock(sql, id);
      if (sql.join('').includes('FROM tasks')) vi.setSystemTime(new Date('2026-12-31T17:00:01Z'));
      return rows;
    });
    await f.run('mark_task_done', { taskId: current.id });
    expect(f.completions()[0].onDate).toEqual(new Date('2027-01-01'));
    expect(f.messages()[0].payload).toMatchObject({ onDate: '2027-01-01' });
  });

  it('TEAM-09/13: notification uses the committed completion day even if posting crosses Hanoi midnight', async () => {
    const f = setup(MANAGER); const current = f.seed({ repeat: 'DAILY' });
    const transaction = f.db.$transaction.getMockImplementation()!;
    f.db.$transaction.mockImplementation(async work => {
      const result = await transaction(work);
      if (f.completions().length > 0) vi.setSystemTime(new Date('2026-12-31T17:00:01Z'));
      return result;
    });
    await f.run('mark_task_done', { taskId: current.id });
    expect(f.completions()[0].onDate).toEqual(new Date('2026-12-31'));
    expect(f.messages()[0].payload).toMatchObject({ onDate: '2026-12-31' });
  });

  it('TEAM-13: a creator who is not the assignee cannot mark done', async () => {
    const f = setup(MANAGER); const current = f.seed({ createdById: MANAGER, assigneeId: OTHER, buildingId: 20 });
    expect(await f.run('mark_task_done', { taskId: current.id })).toBe(OUT_OF_SCOPE);
    expect(f.rows()[0].doneAt).toBeNull(); expect(f.messages()).toHaveLength(0);
  });

  it.each(['hidden', 'missing', 'stopped', 'expired'])('TEAM-09/13: %s tasks cannot be marked done', async kind => {
    const f = setup(MANAGER); const current = f.seed({ isActive: kind !== 'stopped',
      ...(kind === 'hidden' ? { assigneeId: OTHER, createdById: OTHER } : {}),
      ...(kind === 'expired' ? { repeat: 'DAILY', dueDate: new Date('2026-12-30') } : {}) });
    expect(await f.run('mark_task_done', { taskId: kind === 'missing' ? 999 : current.id }))
      .toBe(kind === 'hidden' || kind === 'missing' ? OUT_OF_SCOPE : CONFLICT);
    expect(f.rows()[0].doneAt).toBeNull(); expect(f.completions()).toHaveLength(0); expect(f.messages()).toHaveLength(0);
  });

  it.each([{ taskId: 0 }, { taskId: 2_147_483_648 }, { taskId: '1' }, { taskId: 1, assigneeId: MANAGER }, { taskId: 1, origin: 'PAGE' }])('TEAM-09: bad done input cannot bypass the DTO (%j)', async input => {
    const f = setup(MANAGER); f.seed();
    expect(await f.run('mark_task_done', input)).toBe(INVALID);
    expect(f.db.$transaction).not.toHaveBeenCalled(); expect(f.messages()).toHaveLength(0);
  });

  it.each(['propose_task', 'propose_task_change', 'mark_task_done'])('TEAM-01: %s rejects an actor locked after tools were built', async name => {
    const f = setup(MANAGER); const current = f.seed({ createdById: MANAGER });
    f.users.get(MANAGER)!.isActive = false;
    const input = name === 'propose_task' ? proposalInput : { taskId: current.id, ...(name === 'propose_task_change' ? { title: 'Khác' } : {}) };
    expect(await f.run(name, input)).toBe(OUT_OF_SCOPE);
    expect(f.messages()).toHaveLength(0); expect(f.rows()[0].doneAt).toBeNull(); expect(f.completions()).toHaveLength(0);
  });

  it('TEAM-09/13/17: a failed group post keeps completion, reports the posting failure and logs no task content', async () => {
    const f = setup(MANAGER); const current = f.seed();
    f.db.teamMessage.create.mockRejectedValueOnce(new Error(`database failure: ${TITLE}`));
    expect(JSON.parse(await f.run('mark_task_done', { taskId: current.id }) as string)).toEqual({ taskId: current.id, done: true, groupPosted: false });
    expect(f.rows()[0].doneAt).toEqual(NOW); expect(f.messages()).toHaveLength(0); expect(f.events).toHaveLength(0);
    expect(logged.join('\n')).toContain(`TEAM-09: done notice failed for task ${current.id}`);
    expect(logged.join('\n')).not.toContain(TITLE);
  });

  it('TEAM-17: proposal insert failures log only the error name, never arguments or task title', async () => {
    const f = setup(); f.db.teamMessage.create.mockRejectedValueOnce(new Error(`private ${TITLE}`));
    await f.run('propose_task', proposalInput);
    expect(logged.join('\n')).toContain('Error'); expect(logged.join('\n')).not.toContain(TITLE);
    expect(f.messages()).toHaveLength(0); expect(f.events).toHaveLength(0);
  });
});

describe('TEAM-09 assistant with real task tools and ChatbotService', () => {
  it.each(['proposal', 'done', 'provider error after done'])('TEAM-08/09/13: %s produces one tool reply without an extra model or busy line', async kind => {
    const f = setup(MANAGER); const current = f.seed({ createdById: MANAGER });
    const command = await f.db.$transaction(async () => f.db.teamMessage.create({
      data: { threadId: GROUP, senderId: MANAGER, kind: 'TEXT', body: `@bot ${TITLE}` },
    })) as TeamMessageRow;
    const toolRunner = vi.fn(async (params: { tools: BetaRunnableTool[] }) => {
      const name = kind === 'proposal' ? 'propose_task' : 'mark_task_done';
      const tool = params.tools.find(tool => tool.name === name)!;
      await tool.run(kind === 'proposal' ? proposalInput : { taskId: current.id });
      if (kind === 'provider error after done') throw new Error(`provider error: ${TITLE}`);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Một câu trả lời thừa từ mô hình' }] } as unknown as BetaMessage;
    });
    const client = { beta: { messages: { toolRunner } } } as unknown as Anthropic;
    const contacts = new BuildingContactService(new SettingsService(f.prisma));
    const chat = new ChatbotService(client, new PublicRoomsService(f.prisma, contacts), new PublicBuildingsService(f.prisma, contacts));
    const staff = { tools: () => [] } as unknown as StaffChatService;
    const assistant = new TeamAssistantService(f.prisma, chat, f.bot, f.service, staff);
    await assistant.answer(MANAGER, command.id);
    expect(toolRunner).toHaveBeenCalledOnce();
    expect(f.messages()).toHaveLength(2); expect(f.events).toHaveLength(1);
    expect(f.messages()[1].kind).toBe(kind === 'proposal' ? 'TASK_PROPOSAL' : 'BOT');
    if (kind === 'proposal') expect(f.rows()[0].doneAt).toBeNull();
    else expect(f.messages()[1].payload).toMatchObject({ type: 'task_done', taskId: current.id });
    expect(logged.join('\n')).not.toContain(TITLE);
  });
});
