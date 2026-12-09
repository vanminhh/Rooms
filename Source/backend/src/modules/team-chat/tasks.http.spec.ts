import { type INestApplication, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Prisma, Role, Task, TaskCompletion } from '@prisma/client';
import type { MockInstance } from 'vitest';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaModule } from '../../common/prisma/prisma.module.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatModule } from './team-chat.module.js';
import { TasksService, type TaskView } from './tasks.service.js';

const ROOT = '/api/v1/staff/tasks';
const BOSS = 1;
const MANAGER = 2;
const OTHER_MANAGER = 3;
const TENANT = 4;
const GUEST = 5;
const LOCKED_MANAGER = 6;
const NOW = new Date('2026-12-31T16:59:00.000Z'); // 23:59 Hanoi, before the year boundary.
const TODAY = new Date('2026-12-31T00:00:00.000Z');

interface UserRow { id: number; role: Role; fullName: string; isActive: boolean; passwordHash: string; mustChangePassword: boolean }
interface BuildingRow { id: number; code: string; isActive: boolean; managerId: number | null }
type Predicate = {
  [key: string]: undefined | null | string | number | boolean | Date | Predicate | Predicate[] | unknown[];
};
type TaskInclude = { completions: { where: { onDate: Date } } };

let users: Map<number, UserRow>;
let buildings: BuildingRow[];
let tasks: Task[];
let inquiriesByTask: Map<number, { id: number; recipientId: number }>;
let completions: TaskCompletion[];
let inTransaction = false;
const calls: string[] = [];
const logged: string[] = [];
const postStates: Array<{ inTransaction: boolean; lastCall: string | undefined }> = [];

// Only database predicates and relation projections are simulated; task grouping and permissions run in the real service.
function matches(row: unknown, predicate: unknown): boolean {
  if (predicate === undefined) return true;
  if (predicate instanceof Date) return row instanceof Date && row.getTime() === predicate.getTime();
  if (predicate === null || typeof predicate !== 'object') return row === predicate;
  return Object.entries(predicate).every(([key, value]) => {
    if (key === 'OR') return (value as unknown[]).some(rule => matches(row, rule));
    if (key === 'in') return (value as unknown[]).includes(row);
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}

function seed(overrides: Partial<Task> = {}): Task {
  const row: Task = {
    id: tasks.length + 1, title: 'Liên hệ khách', assigneeId: MANAGER, createdById: BOSS,
    buildingId: null, repeat: 'NONE', dueDate: null, doneAt: null, isActive: true, sourceMessageId: null,
    createdAt: new Date(), updatedAt: new Date(), ...overrides,
  };
  tasks.push(row);
  return row;
}

function project(row: Task, include: TaskInclude) {
  const assignee = users.get(row.assigneeId)!;
  const building = buildings.find(b => b.id === row.buildingId);
  return {
    ...row, assignee: { fullName: assignee.fullName, isActive: assignee.isActive, role: assignee.role },
    building: building ? { code: building.code } : null,
    publicInquiry: inquiriesByTask.get(row.id) ?? null,
    completions: completions.filter(c => c.taskId === row.id && matches(c, include.completions.where)),
  };
}

function findMember({ where }: { where: Predicate }) {
  expect(inTransaction).toBe(true);
  calls.push(`member:${JSON.stringify(where.id)}`);
  return [...users.values()].find(user => matches(user, where)) ?? null;
}

function lockTaskScope(sql: TemplateStringsArray, id?: number) {
  expect(inTransaction).toBe(true);
  if (sql.join('').includes('pg_advisory_xact_lock_shared')) {
    calls.push('mapping');
    return [];
  }
  if (id === undefined) throw new Error('Missing assignee lock id');
  if (sql.join('').includes('FROM tasks')) {
    calls.push(`task:${id}`);
    return tasks.some(task => task.id === id) ? [{ id }] : [];
  }
  calls.push(`lock:${id}`);
  return users.has(id) ? [{ id }] : [];
}

const postToGroup = vi.fn(async (_body: string) => {
  postStates.push({ inTransaction, lastCall: calls.at(-1) });
});

const db = {
  user: {
    findUnique: vi.fn(({ where }: { where: { id: number } }) => users.get(where.id) ?? null),
    findFirst: vi.fn(findMember),
  },
  building: {
    findMany: vi.fn(({ where }: { where: Predicate }) => buildings.filter(b => matches(b, where))),
    findFirst: vi.fn(({ where }: { where: Predicate }) => {
      expect(inTransaction).toBe(true);
      return buildings.find(b => matches(b, where)) ?? null;
    }),
  },
  task: {
    create: vi.fn(async ({ data, include }: { data: Prisma.TaskUncheckedCreateInput; include: TaskInclude }) => {
      expect(inTransaction).toBe(true);
      calls.push('insert');
      return project(seed({
        title: data.title, assigneeId: data.assigneeId, createdById: data.createdById, repeat: data.repeat,
        buildingId: data.buildingId ?? null,
        dueDate: data.dueDate == null ? null : new Date(data.dueDate instanceof Date ? data.dueDate.getTime() : data.dueDate),
      }), include);
    }),
    findMany: vi.fn(({ where, include }: { where: Predicate; include: TaskInclude }) => {
      expect(inTransaction).toBe(true);
      return tasks.filter(row => matches(row, where)).map(row => project(row, include));
    }),
    findUnique: vi.fn(({ where, include }: { where: { id: number }; include: TaskInclude }) => {
      expect(inTransaction).toBe(true);
      const task = tasks.find(row => row.id === where.id);
      return task ? project(task, include) : null;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Predicate; data: Prisma.TaskUncheckedUpdateManyInput }) => {
      expect(inTransaction).toBe(true);
      const found = tasks.filter(row => matches(row, where));
      const defined = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
      for (const row of found) Object.assign(row, defined, { updatedAt: new Date() });
      calls.push('update');
      return { count: found.length };
    }),
  },
  taskCompletion: {
    create: vi.fn(async ({ data }: { data: Prisma.TaskCompletionUncheckedCreateInput }) => {
      expect(inTransaction).toBe(true);
      const onDate = new Date(data.onDate instanceof Date ? data.onDate.getTime() : data.onDate);
      if (completions.some(row => row.taskId === data.taskId && row.onDate.getTime() === onDate.getTime())) {
        throw Object.assign(new Error('Duplicate daily completion'), { code: 'P2002' });
      }
      const row = { taskId: data.taskId, onDate, createdAt: new Date() };
      completions.push(row);
      calls.push('completion:create');
      return row;
    }),
    deleteMany: vi.fn(async ({ where }: { where: Predicate }) => {
      expect(inTransaction).toBe(true);
      const before = completions.length;
      completions = completions.filter(row => !matches(row, where));
      calls.push('completion:delete');
      return { count: before - completions.length };
    }),
  },
  $queryRaw: vi.fn(lockTaskScope),
  $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
    const before = structuredClone(tasks);
    const beforeCompletions = structuredClone(completions);
    calls.push('begin');
    inTransaction = true;
    try {
      const result = await work(db);
      calls.push('commit');
      return result;
    } catch (error) {
      tasks = before;
      completions = beforeCompletions;
      calls.push('rollback');
      throw error;
    } finally {
      inTransaction = false;
    }
  }),
  // A-48: deliberately no auditLog delegate. An unexpected audit write fails the HTTP request.
};

describe('BE-TEAM-08 task routes over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let warnSpy: MockInstance<Logger['warn']>;
  let errorSpy: MockInstance<Logger['error']>;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-tasks-http-secret-0123456789abcdef');
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({}), PrismaModule, TeamChatModule],
      providers: [
        TokenService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: MustChangePasswordGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PrismaService).useValue(db)
      .overrideProvider(TeamChatGateway).useValue({})
      .overrideProvider(TeamBotService).useValue({ postToGroup })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = moduleRef.get(TokenService);
    const captureLog = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
    warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(captureLog);
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(captureLog);
    for (const level of ['log', 'debug', 'verbose'] as const) vi.spyOn(Logger.prototype, level).mockImplementation(captureLog);
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) vi.spyOn(Logger, level).mockImplementation(captureLog);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    users = new Map(([
      [BOSS, 'BOSS', 'Boss'], [MANAGER, 'MANAGER', 'Quản lý Cầu Giấy'], [OTHER_MANAGER, 'MANAGER', 'Quản lý Đống Đa'],
      [TENANT, 'TENANT', 'Khách thuê'], [GUEST, 'GUEST', 'Khách'], [LOCKED_MANAGER, 'MANAGER', 'Đã khóa'],
    ] as const).map(([id, role, fullName]) => [id, {
      id, role, fullName, isActive: id !== LOCKED_MANAGER, passwordHash: `tasks-hash-${id}`, mustChangePassword: false,
    }]));
    buildings = [
      { id: 10, code: 'CG01', managerId: MANAGER, isActive: true },
      { id: 20, code: 'DD01', managerId: OTHER_MANAGER, isActive: true },
      { id: 30, code: 'HM01', managerId: MANAGER, isActive: false },
    ];
    tasks = [];
    inquiriesByTask = new Map();
    completions = [];
    calls.length = 0;
    logged.length = 0;
    postStates.length = 0;
    inTransaction = false;
    db.user.findFirst.mockImplementation(findMember);
    db.$queryRaw.mockImplementation(lockTaskScope);
  });

  afterEach(() => vi.useRealTimers());
  afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  type Body = { data?: { task?: TaskView; tasks?: TaskView[] }; error?: { code: string; fields?: Record<string, string> } };
  const call = async (id: number | null, method: string, query = '', body?: unknown) => {
    const headers: Record<string, string> = {};
    if (id !== null) headers.Authorization = `Bearer ${await tokens.signAccessToken(users.get(id)!)}`;
    const response = await inProcessHttp(app, method, ROOT + query, body, headers);
    return { ...response, body: response.body as Body };
  };
  const payload = (overrides: Record<string, unknown> = {}) => ({ assigneeId: MANAGER, title: 'Liên hệ khách', repeat: 'NONE', ...overrides });
  const create = (id: number, overrides: Record<string, unknown> = {}) => call(id, 'POST', '', payload(overrides));
  type Action = 'update' | 'done' | 'undone' | 'stop';
  const mutate = (actor: number | null, action: Action, id = 1, body?: unknown) => action === 'update'
    ? call(actor, 'PATCH', `/${id}`, body ?? { title: 'Việc đã sửa' })
    : call(actor, 'POST', `/${id}/${action}`, body);

  it('INQ-04: task links disclose inquiry IDs only to the recipient and Boss', async () => {
    const own = seed({ assigneeId: MANAGER });
    const moved = seed({ assigneeId: MANAGER });
    inquiriesByTask.set(own.id, { id: 42, recipientId: MANAGER });
    inquiriesByTask.set(moved.id, { id: 43, recipientId: OTHER_MANAGER });
    const managerRows = (await call(MANAGER, 'GET')).body.data!.tasks!;
    expect(managerRows.map(row => row.publicInquiryId)).toEqual([42, undefined]);
    expect((await call(BOSS, 'GET')).body.data!.tasks!.map(row => row.publicInquiryId)).toEqual([42, 43]);
    expect((await call(OTHER_MANAGER, 'GET')).body.data!.tasks).toEqual([]);
    expect(db.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({ publicInquiry: { select: { id: true, recipientId: true } } }),
    }));
  });

  it.each([[BOSS, MANAGER], [BOSS, BOSS], [MANAGER, MANAGER]])('TEAM-11/TEAM-13/A-48: actor %i assigns to %i, commits then posts exactly once without audit', async (actor, assigneeId) => {
    const response = await create(actor!, { assigneeId, title: '  Liên hệ khách  ', buildingId: 10 });
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data!.task).toEqual({
      id: 1, title: 'Liên hệ khách', assigneeId, assigneeName: users.get(assigneeId!)!.fullName,
      buildingId: 10, buildingCode: 'CG01', repeat: 'NONE', dueDate: null, doneAt: null, doneToday: false,
      isActive: true, overdue: false, group: 'today', canDone: true, canEdit: true,
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].createdById).toBe(actor);
    expect(calls).toEqual(['begin', 'mapping', `member:${actor}`, `lock:${assigneeId}`, `member:${assigneeId}`, 'insert', 'commit']);
    expect(db.$queryRaw.mock.calls[1][0].join('?')).toBe('SELECT id FROM users WHERE id = ? FOR SHARE');
    expect(db.$queryRaw.mock.calls[1][1]).toBe(assigneeId);
    expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
    expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`${users.get(actor!)!.fullName} đã giao: Liên hệ khách`);
    expect(db).not.toHaveProperty('auditLog');
  });

  it('TEAM-11: a manager cannot assign to another manager', async () => {
    const response = await create(MANAGER, { assigneeId: OTHER_MANAGER });
    expect(response.status).toBe(403);
    expect(response.body.error!.code).toBe('FORBIDDEN');
    expect(calls).not.toContain(`lock:${OTHER_MANAGER}`);
    expect(tasks).toHaveLength(0);
    expect(postToGroup).not.toHaveBeenCalled();
  });

  it.each([LOCKED_MANAGER, TENANT, GUEST, 999])('TEAM-11: recipient %i outside active membership is FORBIDDEN', async assigneeId => {
    const response = await create(BOSS, { assigneeId });
    expect(response.status).toBe(403);
    expect(response.body.error!.code).toBe('FORBIDDEN');
    expect(tasks).toHaveLength(0);
    expect(postToGroup).not.toHaveBeenCalled();
  });

  it('TEAM-11: rechecks the assignee after waiting for the user lock', async () => {
    db.$queryRaw.mockImplementation((sql, id) => {
      const result = lockTaskScope(sql, id);
      if (id === MANAGER) users.get(id)!.isActive = false;
      return result;
    });
    const response = await create(BOSS);
    expect(response.status).toBe(403);
    expect(response.body.error!.code).toBe('FORBIDDEN');
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it('TEAM-12: takes the shared mapping lock first and rechecks a building reassigned while waiting', async () => {
    db.$queryRaw.mockImplementationOnce(sql => {
      const result = lockTaskScope(sql);
      buildings[0].managerId = OTHER_MANAGER;
      return result;
    });
    const response = await create(BOSS, { buildingId: 10 });
    expect(response.status).toBe(400);
    expect(response.body.error!.fields!.buildingId).toBe('Tòa không hợp lệ cho người nhận việc');
    const firstLock = db.$queryRaw.mock.calls[0][0].join('');
    expect(firstLock).toContain('pg_advisory_xact_lock_shared');
    expect(firstLock).toContain('viewing-responsibility-map');
    expect(calls.slice(0, 3)).toEqual(['begin', 'mapping', `member:${BOSS}`]);
    expect(db.task.create).not.toHaveBeenCalled();
    expect(postToGroup).not.toHaveBeenCalled();
  });

  it.each(['GET', 'POST'])('TEAM-01: %s requires authentication and hides tasks from tenants and guests', async method => {
    expect((await call(null, method, '', payload())).status).toBe(401);
    for (const id of [TENANT, GUEST]) {
      const response = await call(id, method, '', payload());
      expect(response.status).toBe(404);
      expect(response.body.error!.code).toBe('NOT_FOUND');
    }
    expect(db.task.findMany).not.toHaveBeenCalled();
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it.each(['GET', 'POST'])('TEAM-01: %s rechecks membership inside the transaction', async method => {
    db.user.findFirst.mockImplementationOnce(() => null);
    const response = await call(MANAGER, method, '', payload());
    expect(response.status).toBe(404);
    expect(db.task.findMany).not.toHaveBeenCalled();
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it.each(['', '   ', 'a'.repeat(201), `a${String.fromCharCode(0)}b`, null, 5])('TEAM-12: rejects invalid title %#', async title => {
    const response = await create(BOSS, { title });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { title: expect.any(String) } });
    expect(tasks).toHaveLength(0);
    expect(postToGroup).not.toHaveBeenCalled();
  });

  it.each([1, 200])('TEAM-12: accepts a title of %i characters after trim', async length => {
    const response = await create(BOSS, { title: `  ${'a'.repeat(length)}  ` });
    expect(response.status).toBe(201);
    expect(response.body.data!.task!.title).toBe('a'.repeat(length));
  });

  it.each(['2026-12-30', '2026-02-30'])('TEAM-12: rejects invalid or past calendar dueDate %s', async dueDate => {
    const response = await create(BOSS, { dueDate });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { dueDate: 'Hạn phải từ hôm nay trở đi' } });
    expect(tasks).toHaveLength(0);
  });

  it.each(['2026-12-31T00:00:00Z', '', null])('TEAM-12: rejects invalid dueDate format %s with a format error', async dueDate => {
    const response = await create(BOSS, { dueDate });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { dueDate: 'Hạn không hợp lệ' } });
    expect(tasks).toHaveLength(0);
  });

  it.each(['2026-12-31', '2027-01-01'])('TEAM-12/G-02: accepts dueDate %s on or after the Hanoi date', async dueDate => {
    const response = await create(BOSS, { dueDate, repeat: 'DAILY' });
    expect(response.status).toBe(201);
    expect(response.body.data!.task).toMatchObject({ dueDate, repeat: 'DAILY', group: 'today', doneToday: false });
  });

  it.each([20, 30, 999])('TEAM-12: rejects inactive, missing or out-of-scope building %i for a manager', async buildingId => {
    const response = await create(BOSS, { buildingId });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { buildingId: 'Tòa không hợp lệ cho người nhận việc' } });
    expect(tasks).toHaveLength(0);
  });

  it('TEAM-12: Boss may receive a task in any active building', async () => {
    const response = await create(BOSS, { assigneeId: BOSS, buildingId: 20 });
    expect(response.status).toBe(201);
    expect(response.body.data!.task!.buildingCode).toBe('DD01');
  });

  it.each([
    { assigneeId: 0 }, { assigneeId: 1.5 }, { assigneeId: 2_147_483_648 }, { assigneeId: true },
    { buildingId: 0 }, { buildingId: 1.5 }, { buildingId: null }, { repeat: 'WEEKLY' },
    { doneAt: '2026-12-31T00:00:00Z' }, { createdById: MANAGER },
  ])('TEAM-12: invalid identifiers, repeat and unknown fields are refused %#', async overrides => {
    const response = await create(BOSS, overrides);
    expect(response.status).toBe(400);
    expect(response.body.error!.code).toBe('VALIDATION_FAILED');
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it('TEAM-14/G-02: groups only running tasks at 23:59 Hanoi across the year boundary', async () => {
    seed({ id: 1, repeat: 'DAILY' });
    seed({ id: 2, repeat: 'DAILY', dueDate: new Date('2026-12-30') });
    seed({ id: 3, dueDate: new Date('2026-12-30') });
    seed({ id: 4, dueDate: new Date('2027-01-01') });
    seed({ id: 5 });
    seed({ id: 6, dueDate: new Date('2027-01-01'), doneAt: new Date('2026-12-30T17:00:00Z') });
    seed({ id: 7, doneAt: new Date('2026-12-30T16:59:59.999Z') });
    seed({ id: 8, dueDate: TODAY });
    seed({ id: 9, repeat: 'DAILY', isActive: false });
    completions.push({ taskId: 1, onDate: TODAY, createdAt: NOW });
    const response = await call(BOSS, 'GET');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data!.tasks!.map(task => [task.id, task.group, task.doneToday, task.overdue])).toEqual([
      [1, 'today', true, false], [3, 'overdue', false, true], [4, 'upcoming', false, false],
      [5, 'today', false, false], [6, 'today', true, false], [8, 'today', false, false],
    ]);
    expect(response.body.data!.tasks!.find(task => task.id === 6)!.doneAt).toBe('2026-12-30T17:00:00.000Z');
    expect(postToGroup).not.toHaveBeenCalled();
    expect(db.task.create).not.toHaveBeenCalled();
  });

  it('TEAM-14/G-02: at Hanoi New Year, yesterday completions and expired daily tasks disappear', async () => {
    seed({ id: 1, repeat: 'DAILY', dueDate: TODAY });
    seed({ id: 2, doneAt: new Date('2026-12-31T16:59:00Z') });
    seed({ id: 3, repeat: 'DAILY' });
    seed({ id: 4, dueDate: new Date('2027-01-01') });
    completions.push({ taskId: 3, onDate: TODAY, createdAt: NOW });
    vi.setSystemTime(new Date('2026-12-31T17:00:00Z'));

    const response = await call(BOSS, 'GET');
    expect(response.status).toBe(200);
    expect(response.body.data!.tasks!.map(task => [task.id, task.group, task.doneToday])).toEqual([
      [3, 'today', false], [4, 'today', false],
    ]);
  });

  it('TEAM-14: a manager cannot use assigneeId to see somebody else\'s tasks', async () => {
    seed({ assigneeId: MANAGER }); seed({ assigneeId: OTHER_MANAGER }); seed({ assigneeId: BOSS });
    const response = await call(MANAGER, 'GET', `?assigneeId=${OTHER_MANAGER}`);
    expect(response.status).toBe(200);
    expect(response.body.data!.tasks!.map(task => task.assigneeId)).toEqual([MANAGER]);
    expect(db.task.findMany.mock.calls[0][0].where.assigneeId).toBe(MANAGER);
  });

  it('TEAM-14: Boss can filter by assignee', async () => {
    seed({ assigneeId: MANAGER }); seed({ assigneeId: OTHER_MANAGER }); seed({ assigneeId: BOSS });
    const response = await call(BOSS, 'GET', `?assigneeId=${OTHER_MANAGER}`);
    expect(response.status).toBe(200);
    expect(response.body.data!.tasks!.map(task => task.assigneeId)).toEqual([OTHER_MANAGER]);
  });

  it.each(['today', 'overdue', 'upcoming'])('TEAM-14: filters view=%s', async view => {
    seed({ id: 1 }); seed({ id: 2, dueDate: new Date('2026-12-30') }); seed({ id: 3, dueDate: new Date('2027-01-01') });
    const response = await call(BOSS, 'GET', `?view=${view}`);
    expect(response.status).toBe(200);
    expect(response.body.data!.tasks!.map(task => task.group)).toEqual([view]);
  });

  it.each(['?view=abc', '?assigneeId=0', '?assigneeId=abc', '?page=1'])('TEAM-14: rejects invalid or unknown query %s', async query => {
    const response = await call(BOSS, 'GET', query);
    expect(response.status).toBe(400);
    expect(response.body.error!.code).toBe('VALIDATION_FAILED');
    expect(db.task.findMany).not.toHaveBeenCalled();
  });

  it('TEAM-13: returns the owner/creator rights and labels a locked assignee for Boss', async () => {
    seed({ id: 1, assigneeId: MANAGER, createdById: OTHER_MANAGER });
    seed({ id: 2, assigneeId: MANAGER, createdById: MANAGER });
    seed({ id: 3, assigneeId: LOCKED_MANAGER });
    const manager = await call(MANAGER, 'GET');
    expect(manager.body.data!.tasks!.map(task => [task.id, task.canDone, task.canEdit])).toEqual([[1, true, false], [2, true, true]]);
    const boss = await call(BOSS, 'GET');
    expect(boss.body.data!.tasks!.every(task => task.canDone && task.canEdit)).toBe(true);
    expect(boss.body.data!.tasks!.find(task => task.id === 3)!.assigneeName).toBe('Đã khóa (tài khoản đã khóa)');
  });

  it('TEAM-13/TEAM-17/A-48: a failed group post retains the task, returns 201 and logs no title', async () => {
    const title = 'Nội dung việc riêng tư';
    postToGroup.mockRejectedValueOnce(new Error(title));
    const response = await create(BOSS, { title });
    expect(response.status).toBe(201);
    expect(response.body.data!.task!.title).toBe(title);
    expect(tasks).toHaveLength(1);
    expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`Boss đã giao: ${title}`);
    expect(warnSpy).toHaveBeenCalledExactlyOnceWith('TEAM-13: group line failed for task 1');
    expect(logged.join('\n')).not.toContain(title);
    expect(db).not.toHaveProperty('auditLog');
  });

  it('TEAM-17: a database failure containing a task title is redacted by the HTTP error filter', async () => {
    const title = 'Nội dung việc trong lỗi truy vấn';
    db.task.create.mockRejectedValueOnce(new Error(`Task insert failed: ${title}`));

    const response = await create(BOSS, { title });
    expect(response.status).toBe(500);
    expect(response.body.error!.code).toBe('INTERNAL_ERROR');
    expect(logged.join('\n')).not.toContain(title);
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith('Team request failed');
    expect(tasks).toHaveLength(0);
    expect(postToGroup).not.toHaveBeenCalled();
  });

  describe('part B task mutations', () => {
    it.each([MANAGER, BOSS])('TEAM-13: the assignee or Boss (%i) can mark a task done', async actor => {
      seed();
      const response = await mutate(actor, 'done');
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.data!.task).toMatchObject({ id: 1, doneToday: true, doneAt: NOW.toISOString() });
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`${users.get(actor)!.fullName} đã xong: Liên hệ khách`);
      expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
      expect(calls).toEqual(['begin', 'mapping', `lock:${actor}`, `member:${actor}`, 'task:1', 'update', 'commit']);
      expect(db.$queryRaw.mock.calls[1][0].join('?')).toBe('SELECT id FROM users WHERE id = ? FOR SHARE');
      expect(db.$queryRaw.mock.calls[1][1]).toBe(actor);
      expect(db.$queryRaw.mock.calls[2][0].join('?')).toBe('SELECT id FROM tasks WHERE id = ? FOR UPDATE');
      expect(db.$queryRaw.mock.calls[2][1]).toBe(1);
      expect(db).not.toHaveProperty('auditLog');
    });

    it.each([MANAGER, BOSS])('TEAM-13: the assignee or Boss (%i) can undo today\'s completion', async actor => {
      seed({ doneAt: NOW });
      const response = await mutate(actor, 'undone');
      expect(response.status).toBe(200);
      expect(response.body.data!.task).toMatchObject({ doneToday: false, doneAt: null });
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`${users.get(actor)!.fullName} đã hoàn tác: Liên hệ khách`);
      expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
    });

    it.each(['done', 'undone'] as const)('TEAM-13: a creator who is not the assignee cannot %s', async action => {
      seed({ createdById: OTHER_MANAGER, doneAt: action === 'undone' ? NOW : null });
      const response = await mutate(OTHER_MANAGER, action);
      expect(response.status).toBe(403);
      expect(response.body.error!.code).toBe('FORBIDDEN');
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'stop'] as const)('TEAM-13: the creator can %s a task assigned to somebody else', async action => {
      seed({ createdById: OTHER_MANAGER });
      const response = await mutate(OTHER_MANAGER, action);
      expect(response.status).toBe(200);
      const title = action === 'update' ? 'Việc đã sửa' : 'Liên hệ khách';
      const verb = action === 'update' ? 'sửa' : 'dừng';
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`Quản lý Đống Đa đã ${verb}: ${title}`);
      expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
    });

    it.each(['update', 'stop'] as const)('TEAM-13: an assignee who is not the creator cannot %s', async action => {
      seed({ createdById: OTHER_MANAGER });
      const response = await mutate(MANAGER, action);
      expect(response.status).toBe(403);
      expect(response.body.error!.code).toBe('FORBIDDEN');
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'done', 'undone', 'stop'] as const)('TEAM-13: unrelated and missing task ids are NOT_FOUND for %s', async action => {
      seed({ doneAt: action === 'undone' ? NOW : null });
      const unrelated = await mutate(OTHER_MANAGER, action);
      const missing = await mutate(BOSS, action, 999);
      expect(unrelated.status).toBe(404);
      expect(unrelated.body.error!.code).toBe('NOT_FOUND');
      expect(missing.status).toBe(404);
      expect(missing.body.error!.code).toBe('NOT_FOUND');
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(db.taskCompletion.create).not.toHaveBeenCalled();
      expect(db.taskCompletion.deleteMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'done', 'undone', 'stop'] as const)('TEAM-01: %s requires authentication and excludes tenant/guest accounts', async action => {
      seed();
      expect((await mutate(null, action)).status).toBe(401);
      for (const actor of [TENANT, GUEST]) {
        const response = await mutate(actor, action);
        expect(response.status).toBe(404);
        expect(response.body.error!.code).toBe('NOT_FOUND');
      }
      expect(db.task.findUnique).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'done', 'undone', 'stop'] as const)('TEAM-01: %s rechecks membership inside its transaction', async action => {
      seed();
      db.user.findFirst.mockImplementationOnce(() => null);
      const response = await mutate(MANAGER, action);
      expect(response.status).toBe(404);
      expect(db.task.findUnique).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'done', 'undone', 'stop'] as const)('TEAM-01: %s locks the actor before membership and rejects deletion committed while waiting', async action => {
      seed({ createdById: MANAGER, doneAt: action === 'undone' ? NOW : null });
      db.$queryRaw.mockImplementation((sql, id) => {
        const result = lockTaskScope(sql, id);
        if (sql.join('').includes('FROM users') && id === MANAGER) users.get(id)!.isActive = false;
        return result;
      });
      const response = await mutate(MANAGER, action);
      expect(response.status).toBe(404);
      expect(response.body.error!.code).toBe('NOT_FOUND');
      expect(calls).toEqual(['begin', 'mapping', `lock:${MANAGER}`, `member:${MANAGER}`, 'rollback']);
      expect(db.$queryRaw.mock.calls[1][0].join('?')).toBe('SELECT id FROM users WHERE id = ? FOR SHARE');
      expect(db.task.findUnique).not.toHaveBeenCalled();
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(db.taskCompletion.create).not.toHaveBeenCalled();
      expect(db.taskCompletion.deleteMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it('TEAM-13: a DAILY task can be completed only once per Hanoi day', async () => {
      seed({ repeat: 'DAILY' });
      const first = await mutate(MANAGER, 'done');
      expect(first.status).toBe(200);
      expect(first.body.data!.task).toMatchObject({ doneToday: true, doneAt: null });
      expect(completions).toEqual([{ taskId: 1, onDate: TODAY, createdAt: NOW }]);
      const second = await mutate(MANAGER, 'done');
      expect(second.status).toBe(409);
      expect(second.body.error!.code).toBe('CONFLICT_STATE');
      expect(completions).toHaveLength(1);
      expect(postToGroup).toHaveBeenCalledOnce();
      expect(db.task.updateMany).not.toHaveBeenCalled();
    });

    it('TEAM-13: a DAILY completion can be undone today, then completed again', async () => {
      seed({ repeat: 'DAILY' });
      expect((await mutate(MANAGER, 'done')).status).toBe(200);
      const undone = await mutate(MANAGER, 'undone');
      expect(undone.status).toBe(200);
      expect(undone.body.data!.task!.doneToday).toBe(false);
      expect(completions).toHaveLength(0);
      const duplicateUndo = await mutate(MANAGER, 'undone');
      expect(duplicateUndo.status).toBe(409);
      expect(duplicateUndo.body.error!.code).toBe('CONFLICT_STATE');
      expect((await mutate(MANAGER, 'done')).status).toBe(200);
      expect(completions).toHaveLength(1);
      expect(postToGroup.mock.calls.map(([body]) => body)).toEqual([
        'Quản lý Cầu Giấy đã xong: Liên hệ khách',
        'Quản lý Cầu Giấy đã hoàn tác: Liên hệ khách',
        'Quản lý Cầu Giấy đã xong: Liên hệ khách',
      ]);
    });

    it('TEAM-13/G-02: after Hanoi midnight a DAILY undo leaves yesterday\'s completion untouched', async () => {
      seed({ repeat: 'DAILY' });
      expect((await mutate(BOSS, 'done')).status).toBe(200);
      vi.setSystemTime(new Date('2026-12-31T17:00:00Z'));
      const response = await mutate(BOSS, 'undone');
      expect(response.status).toBe(409);
      expect(response.body.error!.code).toBe('CONFLICT_STATE');
      expect(completions).toEqual([{ taskId: 1, onDate: TODAY, createdAt: NOW }]);
      expect(postToGroup).toHaveBeenCalledOnce();
    });

    it('TEAM-13: an expired DAILY task cannot be completed', async () => {
      seed({ repeat: 'DAILY', dueDate: new Date('2026-12-30') });
      const response = await mutate(BOSS, 'done');
      expect(response.status).toBe(409);
      expect(response.body.error!.code).toBe('CONFLICT_STATE');
      expect(db.taskCompletion.create).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it('TEAM-13/G-02: a task-lock wait across New Year uses the Hanoi date after the wait', async () => {
      seed({ repeat: 'DAILY' });
      db.$queryRaw.mockImplementation((sql, id) => {
        const result = lockTaskScope(sql, id);
        if (sql.join('').includes('FROM tasks')) vi.setSystemTime(new Date('2026-12-31T17:00:00Z'));
        return result;
      });
      const response = await mutate(BOSS, 'done');
      expect(response.status).toBe(200);
      expect(response.body.data!.task!.doneToday).toBe(true);
      expect(completions[0].onDate).toEqual(new Date('2027-01-01T00:00:00Z'));
      expect(db.task.findUnique.mock.calls[0][0].include.completions.where.onDate).toEqual(new Date('2027-01-01T00:00:00Z'));
    });

    it('TEAM-13: NONE allows done, undo, then done again but refuses duplicate transitions', async () => {
      seed();
      expect((await mutate(BOSS, 'done')).status).toBe(200);
      const duplicateDone = await mutate(BOSS, 'done');
      expect(duplicateDone.status).toBe(409);
      expect(duplicateDone.body.error!.code).toBe('CONFLICT_STATE');
      expect((await mutate(BOSS, 'undone')).status).toBe(200);
      expect(tasks[0].doneAt).toBeNull();
      expect((await mutate(BOSS, 'undone')).status).toBe(409);
      const doneAgain = await mutate(BOSS, 'done');
      expect(doneAgain.status).toBe(200);
      expect(doneAgain.body.data!.task).toMatchObject({ doneAt: NOW.toISOString(), doneToday: true });
      expect(postToGroup.mock.calls.map(([body]) => body)).toEqual([
        'Boss đã xong: Liên hệ khách', 'Boss đã hoàn tác: Liên hệ khách', 'Boss đã xong: Liên hệ khách',
      ]);
    });

    it('TEAM-13/G-02: a NONE task completed on the previous Hanoi day cannot be undone', async () => {
      seed();
      expect((await mutate(BOSS, 'done')).status).toBe(200);
      vi.setSystemTime(new Date('2026-12-31T17:00:00Z'));
      const response = await mutate(BOSS, 'undone');
      expect(response.status).toBe(409);
      expect(response.body.error!.code).toBe('CONFLICT_STATE');
      expect(tasks[0].doneAt).toEqual(NOW);
      expect(postToGroup).toHaveBeenCalledOnce();
    });

    it('TEAM-13: updates title, dueDate and the recipient\'s building, preserving task ownership', async () => {
      seed({ createdById: OTHER_MANAGER });
      const response = await mutate(OTHER_MANAGER, 'update', 1, { title: '  Sửa vòi nước  ', dueDate: '2027-01-01', buildingId: 10 });
      expect(response.status).toBe(200);
      expect(response.body.data!.task).toMatchObject({ title: 'Sửa vòi nước', dueDate: '2027-01-01', buildingId: 10, buildingCode: 'CG01', group: 'upcoming' });
      expect(tasks[0]).toMatchObject({ assigneeId: MANAGER, createdById: OTHER_MANAGER, dueDate: new Date('2027-01-01'), buildingId: 10 });
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith('Quản lý Đống Đa đã sửa: Sửa vòi nước');
      expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
      expect(calls).toEqual(['begin', 'mapping', `lock:${OTHER_MANAGER}`, `member:${OTHER_MANAGER}`, 'task:1', 'update', 'commit']);
      expect(db.$queryRaw.mock.calls[0][0].join('')).toContain('pg_advisory_xact_lock_shared');
    });

    it('TEAM-13: explicit null clears building and deadline, while omitted fields stay unchanged', async () => {
      seed({ buildingId: 10, dueDate: TODAY });
      const response = await mutate(BOSS, 'update', 1, { buildingId: null, dueDate: null });
      expect(response.status).toBe(200);
      expect(response.body.data!.task).toMatchObject({ title: 'Liên hệ khách', buildingId: null, buildingCode: null, dueDate: null, group: 'today' });
      expect(tasks[0].assigneeId).toBe(MANAGER);
    });

    it('TEAM-13: a completed NONE task may still have its due date edited', async () => {
      seed({ doneAt: NOW, buildingId: 10 });
      const response = await mutate(BOSS, 'update', 1, { dueDate: '2027-01-01' });
      expect(response.status).toBe(200);
      expect(response.body.data!.task).toMatchObject({ dueDate: '2027-01-01', doneAt: NOW.toISOString(), doneToday: true, group: 'today', buildingId: 10 });
    });

    it.each([
      [{ dueDate: '2026-12-30' }, 'dueDate'], [{ dueDate: '2026-02-30' }, 'dueDate'],
      [{ dueDate: '2026-12-31T00:00:00Z' }, 'dueDate'], [{ buildingId: 20 }, 'buildingId'],
      [{ buildingId: 30 }, 'buildingId'], [{ buildingId: 999 }, 'buildingId'],
      [{ assigneeId: OTHER_MANAGER }, 'assigneeId'], [{ repeat: 'DAILY' }, 'repeat'],
      [{ title: '' }, 'title'], [{ title: '  ' }, 'title'], [{ title: null }, 'title'],
      [{ title: 'a'.repeat(201) }, 'title'], [{ title: `a${String.fromCharCode(0)}b` }, 'title'],
      [{ buildingId: 0 }, 'buildingId'],
    ] as const)('TEAM-12/TEAM-13: invalid or immutable patch fields fail validation %#', async (body, field) => {
      seed();
      const response = await mutate(BOSS, 'update', 1, body);
      expect(response.status).toBe(400);
      expect(response.body.error!.code).toBe('VALIDATION_FAILED');
      expect(response.body.error!.fields![field]).toEqual(expect.any(String));
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it('TEAM-13: an empty PATCH is rejected with the specified field error', async () => {
      seed();
      const response = await mutate(BOSS, 'update', 1, {});
      expect(response.status).toBe(400);
      expect(response.body.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { title: 'Không có thay đổi nào' } });
      expect(db.task.updateMany).not.toHaveBeenCalled();
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['update', 'stop', 'done', 'undone'] as const)('TEAM-13: stopping preserves history and blocks a subsequent %s', async action => {
      seed({ doneAt: action === 'undone' ? NOW : null });
      const stopped = await mutate(BOSS, 'stop');
      expect(stopped.status).toBe(200);
      expect(stopped.body.data!.task!.isActive).toBe(false);
      expect(tasks).toHaveLength(1);
      expect(tasks[0].isActive).toBe(false);
      const response = await mutate(BOSS, action);
      expect(response.status).toBe(409);
      expect(response.body.error!.code).toBe('CONFLICT_STATE');
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith('Boss đã dừng: Liên hệ khách');
    });

    it('TEAM-13: stopping somebody else\'s task does not reveal it to an unrelated manager', async () => {
      seed({ isActive: false });
      const response = await mutate(OTHER_MANAGER, 'stop');
      expect(response.status).toBe(404);
      expect(response.body.error!.code).toBe('NOT_FOUND');
    });

    it('TEAM-13: no DELETE route exists', async () => {
      seed();
      expect((await call(BOSS, 'DELETE', '/1')).status).toBe(404);
      expect(tasks).toHaveLength(1);
    });

    it.each(['update', 'stop', 'done', 'undone'] as const)('TEAM-13: a conditional %s with zero affected rows returns CONFLICT_STATE', async action => {
      seed({ doneAt: action === 'undone' ? NOW : null });
      db.task.updateMany.mockResolvedValueOnce({ count: 0 });
      const response = await mutate(BOSS, action);
      expect(response.status).toBe(409);
      expect(response.body.error!.code).toBe('CONFLICT_STATE');
      expect(postToGroup).not.toHaveBeenCalled();
    });

    it.each(['NONE', 'DAILY'] as const)('TEAM-13: direct BOT-origin done/undo of %s emits no page line', async repeat => {
      seed({ repeat });
      const actor: AuthUser = { id: BOSS, role: 'BOSS', buildingIds: null, mustChangePassword: false };
      const service = app.get(TasksService);
      expect((await service.markDone(actor, 1, 'BOT')).task.doneToday).toBe(true);
      expect((await service.markUndone(actor, 1, 'BOT')).task.doneToday).toBe(false);
      expect(postToGroup).not.toHaveBeenCalled();
      expect(db).not.toHaveProperty('auditLog');
    });

    it('TEAM-13: an HTTP caller cannot select BOT origin to suppress the page line', async () => {
      seed();
      const response = await mutate(BOSS, 'done', 1, { origin: 'BOT' });
      expect(response.status).toBe(200);
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith('Boss đã xong: Liên hệ khách');
    });

    it.each(['update', 'stop', 'done', 'undone'] as const)('TEAM-13/TEAM-17/A-48: a failed %s group line retains the mutation and logs only its id', async action => {
      const title = 'Tên việc riêng tư sau cập nhật';
      seed({ title, doneAt: action === 'undone' ? NOW : null });
      postToGroup.mockRejectedValueOnce(new Error(title));
      const response = await mutate(BOSS, action, 1, { title });
      expect(response.status).toBe(200);
      expect(response.body.data!.task!.title).toBe(title);
      expect(tasks).toHaveLength(1);
      const verbs = { update: 'sửa', stop: 'dừng', done: 'xong', undone: 'hoàn tác' };
      expect(postToGroup).toHaveBeenCalledExactlyOnceWith(`Boss đã ${verbs[action]}: ${title}`);
      expect(warnSpy).toHaveBeenCalledExactlyOnceWith('TEAM-13: group line failed for task 1');
      expect(logged.join('\n')).not.toContain(title);
      expect(db).not.toHaveProperty('auditLog');
    });

    it('TEAM-13/TEAM-17: a non-unique completion database error is not changed into a duplicate conflict', async () => {
      const title = 'Tên việc trong lỗi lưu completion';
      seed({ title, repeat: 'DAILY' });
      db.taskCompletion.create.mockRejectedValueOnce(Object.assign(new Error(title), { code: 'P2003' }));
      const response = await mutate(BOSS, 'done');
      expect(response.status).toBe(500);
      expect(response.body.error!.code).toBe('INTERNAL_ERROR');
      expect(completions).toHaveLength(0);
      expect(logged.join('\n')).not.toContain(title);
      expect(postToGroup).not.toHaveBeenCalled();
    });
  });
});
