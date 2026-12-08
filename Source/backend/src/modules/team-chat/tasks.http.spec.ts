import { type INestApplication, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Prisma, Role, Task, TaskCompletion } from '@prisma/client';
import type { MockInstance } from 'vitest';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaModule } from '../../common/prisma/prisma.module.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatModule } from './team-chat.module.js';
import type { TaskView } from './tasks.service.js';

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
    ...row, assignee: { fullName: assignee.fullName, isActive: assignee.isActive },
    building: building ? { code: building.code } : null,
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
  },
  $queryRaw: vi.fn(lockTaskScope),
  $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
    const before = structuredClone(tasks);
    calls.push('begin');
    inTransaction = true;
    try {
      const result = await work(db);
      calls.push('commit');
      return result;
    } catch (error) {
      tasks = before;
      calls.push('rollback');
      throw error;
    } finally {
      inTransaction = false;
    }
  }),
  // A-48: deliberately no auditLog delegate. An unexpected audit write fails the HTTP request.
};

describe('BE-TEAM-08 part A task routes over HTTP', () => {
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
});
