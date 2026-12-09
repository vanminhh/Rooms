import { type INestApplication, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Prisma, Role, Task, TeamGroupMember } from '@prisma/client';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaModule } from '../../common/prisma/prisma.module.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { ANTHROPIC_CLIENT } from '../chatbot/anthropic.provider.js';
import { ManagerChatGateway } from '../chatbot/manager-chat.gateway.js';
import { TeamChatEvents, type TeamChatEvent } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatModule } from './team-chat.module.js';
import type { TeamMessageRow } from './team-message-view.js';
import { type TaskProposalPayload, taskProposalText } from './team-text.js';

const ROOT = '/api/v1/staff/team';
const BOSS = 1;
const MANAGER = 2;
const OTHER = 3;
const TENANT = 4;
const LOCKED = 5;
const GUEST = 6;
const NEW_MANAGER = 7;
const GROUP = 100;
const BOT_DM = 101;
const NOW = new Date('2026-12-08T02:00:00Z');

interface UserRow { id: number; role: Role; fullName: string; isActive: boolean; mustChangePassword: boolean; passwordHash: string }
interface ThreadRow { id: number; kind: 'GROUP' | 'BOT_DM'; userId: number | null }
interface MemberView { userId: number; fullName: string; role: Role }
interface Envelope {
  data?: {
    ok?: boolean; members?: MemberView[]; candidates?: MemberView[]; contacts?: MemberView[];
    threads?: Array<{ id: number; kind: string }>;
    messages?: Array<{ id: number; body: string | null }>;
    tasks?: Array<{ id: number; assigneeId: number }>;
  };
  error?: { code: string; fields?: Record<string, string> };
}

let users: Map<number, UserRow>;
let memberships: Map<number, TeamGroupMember>;
let threads: ThreadRow[];
let messages: TeamMessageRow[];
let tasks: Task[];
let inTransaction = false;
let queue = Promise.resolve();
const committedMessages = new Set<number>();
const published: TeamChatEvent[] = [];
const trace: string[] = [];
const logged: string[] = [];

function matches(row: unknown, predicate: unknown): boolean {
  if (predicate === undefined) return true;
  if (predicate instanceof Date) return row instanceof Date && row.getTime() === predicate.getTime();
  if (predicate === null || typeof predicate !== 'object') return row === predicate;
  return Object.entries(predicate).every(([key, value]) => {
    if (key === 'OR') return (value as unknown[]).some(rule => matches(row, rule));
    if (key === 'in') return (value as unknown[]).includes(row);
    if (key === 'not') return row !== value;
    if (key === 'lt') return row instanceof Date ? value instanceof Date && row < value : typeof row === 'number' && typeof value === 'number' && row < value;
    if (key === 'gt') return row instanceof Date && value instanceof Date && row > value;
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}
function seedMessage(overrides: Partial<TeamMessageRow> = {}): TeamMessageRow {
  const row: TeamMessageRow = { id: Math.max(0, ...messages.map(message => message.id)) + 1,
    threadId: GROUP, kind: 'TEXT', senderId: MANAGER, sender: { fullName: users.get(MANAGER)!.fullName },
    body: 'Tin cũ của nhóm', imageAssetId: null, imageDeletedAt: null, payload: null, proposalState: null,
    createdAt: new Date(), ...overrides };
  messages.push(row);
  if (!inTransaction) committedMessages.add(row.id);
  return row;
}
const groupLines = () => messages.filter(row => row.kind === 'BOT' && row.threadId === GROUP).map(row => row.body);

// Only persistence is faked. Guards, DTOs, services, transaction boundaries and the event bus are real.
// No auditLog delegate: an A-48 violation fails instead of being swallowed by the fake.
const db = {
  setting: { findUnique: vi.fn(async () => null) },
  user: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => users.get(where.id) ?? null),
    findFirst: vi.fn(async ({ where }: { where: unknown }) => [...users.values()].find(user => matches(user, where)) ?? null),
    findMany: vi.fn(async ({ where }: { where: unknown }) => [...users.values()].filter(user => matches(user, where))
      .sort((a, b) => a.id - b.id).map(user => ({ id: user.id, fullName: user.fullName, role: user.role,
        teamGroupMembership: memberships.has(user.id) ? { isActive: memberships.get(user.id)!.isActive } : null }))),
  },
  building: { findMany: vi.fn(async () => []) },
  teamGroupMember: {
    findFirst: vi.fn(async ({ where }: { where: { userId: number; isActive: boolean } }) => {
      const row = memberships.get(where.userId);
      return row && row.isActive === where.isActive ? { ...row } : null;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: unknown; data: { isActive: boolean; updatedById: number } }) => {
      expect(inTransaction).toBe(true);
      const found = [...memberships.values()].filter(row => matches(row, where));
      for (const row of found) Object.assign(row, data, { updatedAt: new Date() });
      trace.push('member:remove');
      return { count: found.length };
    }),
  },
  teamThread: {
    findFirst: vi.fn(async ({ where }: { where: unknown }) => threads.find(thread => matches(thread, where)) ?? null),
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => threads.find(thread => thread.id === where.id) ?? null),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: number } }) => {
      const row = threads.find(thread => thread.id === where.id);
      if (!row) throw new Error('Missing fixture thread');
      return row;
    }),
    create: vi.fn(async ({ data }: { data: { kind: 'GROUP' | 'BOT_DM'; userId?: number } }) => {
      const row: ThreadRow = { id: Math.max(...threads.map(thread => thread.id)) + 1, kind: data.kind, userId: data.userId ?? null };
      threads.push(row); return row;
    }),
  },
  teamReadMark: { findUnique: vi.fn(async () => null) },
  teamMessage: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => structuredClone(messages.find(row => row.id === where.id) ?? null)),
    findFirst: vi.fn(async ({ where }: { where: unknown }) => messages.filter(row => matches(row, where)).at(-1) ?? null),
    findMany: vi.fn(async ({ where, take }: { where: unknown; take: number }) => messages.filter(row => matches(row, where))
      .sort((a, b) => b.id - a.id).slice(0, take).map(row => structuredClone(row))),
    count: vi.fn(async ({ where }: { where: unknown }) => messages.filter(row => matches(row, where)).length),
    updateMany: vi.fn(async ({ where, data }: { where: unknown; data: { proposalState: TeamMessageRow['proposalState'] } }) => {
      const found = messages.filter(row => matches(row, where));
      for (const row of found) Object.assign(row, data);
      return { count: found.length };
    }),
    create: vi.fn(async ({ data }: { data: Prisma.TeamMessageUncheckedCreateInput }) => {
      expect(inTransaction).toBe(true); trace.push('message:create');
      return structuredClone(seedMessage({ threadId: data.threadId, kind: data.kind, senderId: data.senderId ?? null,
        sender: data.senderId ? { fullName: users.get(data.senderId)!.fullName } : null, body: data.body ?? null,
        payload: (data.payload as Prisma.JsonValue | undefined) ?? null, proposalState: data.proposalState ?? null,
        imageAssetId: data.imageAssetId ?? null }));
    }),
  },
  task: { findMany: vi.fn(async ({ where }: { where: unknown }) => tasks.filter(row => matches(row, where)).map(row => ({
    ...row, assignee: users.get(row.assigneeId)!, building: null, completions: [],
  }))) },
  $queryRaw: vi.fn(async (sql: TemplateStringsArray, userId: number) => {
    expect(inTransaction).toBe(true);
    expect(sql.join('')).toContain('FROM users WHERE id = ');
    expect(sql.join('')).toContain('FOR SHARE');
    trace.push(`user-lock:${userId}`);
    return users.has(userId) ? [{ id: userId }] : [];
  }),
  $executeRaw: vi.fn(async (sql: TemplateStringsArray, userId: number, updatedById: number) => {
    expect(inTransaction).toBe(true);
    const text = sql.join('').replace(/\s+/g, ' ');
    expect(text).toContain('INSERT INTO team_group_members');
    expect(text).toContain('ON CONFLICT (user_id) DO UPDATE');
    expect(text).toContain('WHERE team_group_members.is_active = false');
    const old = memberships.get(userId);
    if (old?.isActive) return 0;
    memberships.set(userId, { userId, isActive: true, updatedById, updatedAt: new Date() });
    trace.push('member:add');
    return 1;
  }),
  $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => {
    // Serialize fake transactions so parallel HTTP requests exercise the conditional write, with rollback on rejection.
    const preceding = queue;
    let release!: () => void;
    queue = new Promise<void>(resolve => { release = resolve; });
    await preceding;
    const before = structuredClone({ memberships, threads, messages, tasks });
    inTransaction = true; trace.push('begin');
    try {
      const result = await run(db);
      messages.forEach(row => committedMessages.add(row.id));
      trace.push('commit');
      return result;
    } catch (error) {
      memberships = before.memberships; threads = before.threads; messages = before.messages; tasks = before.tasks;
      trace.push('rollback');
      throw error;
    } finally { inTransaction = false; release(); }
  }),
};

describe('BE-TEAM-14 group members over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-team-members-http-secret-0123456789');
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({}), PrismaModule, TeamChatModule],
      providers: [TokenService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: MustChangePasswordGuard },
        { provide: APP_GUARD, useClass: RolesGuard }],
    })
      .overrideProvider(PrismaService).useValue(db)
      .overrideProvider(ANTHROPIC_CLIENT).useValue(null)
      .overrideProvider(TeamChatGateway).useValue({})
      .overrideProvider(ManagerChatGateway).useValue({})
      .compile();
    app = module.createNestApplication(); configureApp(app); await app.init();
    tokens = module.get(TokenService);
    module.get(TeamChatEvents).changes.subscribe(event => {
      // Another request can already have started; only the emitted row's own commit matters.
      if (event.type === 'message' || event.type === 'proposal') expect(committedMessages.has(event.message.id)).toBe(true);
      published.push(event); trace.push('publish');
    });
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => { logged.push(JSON.stringify(args)); });
      vi.spyOn(Logger, level).mockImplementation((...args: unknown[]) => { logged.push(JSON.stringify(args)); });
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    users = new Map(([
      [BOSS, 'BOSS', 'Boss', true], [MANAGER, 'MANAGER', 'Quản lý Cầu Giấy', true],
      [OTHER, 'MANAGER', 'Quản lý Đống Đa', true], [TENANT, 'TENANT', 'Khách thuê', true],
      [LOCKED, 'MANAGER', 'Quản lý đã khóa', false], [GUEST, 'GUEST', 'Khách', true],
      [NEW_MANAGER, 'MANAGER', 'Quản lý mới', true],
    ] as const).map(([id, role, fullName, isActive]) => [id, { id, role, fullName, isActive,
      mustChangePassword: false, passwordHash: `members-hash-${id}` }]));
    memberships = new Map([MANAGER, OTHER, LOCKED].map(userId => [userId,
      { userId, isActive: userId !== OTHER, updatedById: BOSS, updatedAt: new Date() }]));
    threads = [{ id: GROUP, kind: 'GROUP', userId: null }, { id: BOT_DM, kind: 'BOT_DM', userId: MANAGER }];
    messages = []; committedMessages.clear();
    tasks = [{ id: 1, title: 'Việc vẫn giữ sau khi rời nhóm', assigneeId: MANAGER, createdById: BOSS,
      buildingId: null, repeat: 'NONE', dueDate: null, doneAt: null, isActive: true,
      sourceMessageId: null, createdAt: new Date(), updatedAt: new Date() }];
    inTransaction = false; queue = Promise.resolve(); published.length = 0; trace.length = 0; logged.length = 0;
  });
  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => { await app?.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  async function call(id: number | null, method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (id !== null) headers.Authorization = `Bearer ${await tokens.signAccessToken(users.get(id)!)}`;
    const response = await inProcessHttp(app, method, path.startsWith('/api/') ? path : ROOT + path, body, headers);
    return { ...response, body: response.body as Envelope };
  }
  const add = (target = OTHER, actor = BOSS) => call(actor, 'POST', `/members/${target}`);
  const remove = (target = MANAGER, actor = BOSS) => call(actor, 'POST', `/members/${target}/remove`);
  const error = (response: { status: number; body: Envelope }, status: number, code: string) => {
    expect(response.status).toBe(status); expect(response.body.error?.code).toBe(code);
  };

  it('TEAM-19: Boss adds a manager with one conditional statement and publishes after commit', async () => {
    const response = await add();
    expect(response.status).toBe(200); expect(response.body.data).toEqual({ ok: true });
    expect(memberships.get(OTHER)).toMatchObject({ userId: OTHER, isActive: true, updatedById: BOSS });
    expect(memberships.has(BOSS)).toBe(false);
    expect(db.$executeRaw).toHaveBeenCalledOnce();
    expect(trace.indexOf(`user-lock:${OTHER}`)).toBeLessThan(trace.indexOf('member:add'));
    expect(trace.indexOf('commit')).toBeLessThan(trace.indexOf('message:create'));
    expect(groupLines()).toEqual(['Boss đã thêm Quản lý Đống Đa vào nhóm']);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({ type: 'message', senderId: null, message: { kind: 'BOT' } });
  });

  it('TEAM-19: a new manager starts outside GROUP until the Boss adds them', async () => {
    expect(memberships.has(NEW_MANAGER)).toBe(false);
    error(await call(NEW_MANAGER, 'GET', `/threads/${GROUP}/messages`), 404, 'NOT_FOUND');
    expect((await add(NEW_MANAGER)).status).toBe(200);
    expect(memberships.get(NEW_MANAGER)?.isActive).toBe(true);
    expect((await call(NEW_MANAGER, 'GET', `/threads/${GROUP}/messages`)).status).toBe(200);
    expect(groupLines()).toEqual(['Boss đã thêm Quản lý mới vào nhóm']);
  });

  it('TEAM-19: adding twice conflicts and does not post a second line', async () => {
    expect((await add()).status).toBe(200);
    error(await add(), 409, 'CONFLICT_STATE');
    expect(groupLines()).toHaveLength(1); expect(published).toHaveLength(1);
  });

  it('TEAM-19: concurrent adds yield one membership change and one group line', async () => {
    const responses = await Promise.all([add(), add()]);
    expect(responses.map(response => response.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(memberships.get(OTHER)?.isActive).toBe(true);
    expect(groupLines()).toHaveLength(1); expect(published).toHaveLength(1);
  });

  it('TEAM-19: removal is soft; removing twice conflicts without a second line', async () => {
    expect((await remove()).status).toBe(200);
    expect(memberships.get(MANAGER)).toMatchObject({ isActive: false, updatedById: BOSS });
    expect(users.get(MANAGER)!.isActive).toBe(true);
    error(await remove(), 409, 'CONFLICT_STATE');
    expect(groupLines()).toEqual(['Boss đã xóa Quản lý Cầu Giấy khỏi nhóm']);
    expect(published).toHaveLength(1);
  });

  it('TEAM-19: managers, including those outside GROUP, cannot add or remove', async () => {
    for (const actor of [MANAGER, OTHER, NEW_MANAGER]) {
      error(await add(OTHER, actor), 403, 'FORBIDDEN');
      error(await remove(MANAGER, actor), 403, 'FORBIDDEN');
    }
    expect(db.$executeRaw).not.toHaveBeenCalled();
    expect(db.teamGroupMember.updateMany).not.toHaveBeenCalled();
    expect(groupLines()).toHaveLength(0);
  });

  it('TEAM-19/23: active staff can find private contacts from either side of GROUP without getting group membership data', async () => {
    const outside = await call(OTHER, 'GET', '/contacts');
    expect(outside.status).toBe(200);
    expect(outside.headers['cache-control']).toBe('no-store');
    expect(outside.body.data).toEqual({ contacts: [
      { userId: BOSS, fullName: 'Boss', role: 'BOSS' },
      { userId: MANAGER, fullName: 'Quản lý Cầu Giấy', role: 'MANAGER' },
      { userId: NEW_MANAGER, fullName: 'Quản lý mới', role: 'MANAGER' },
    ] });
    error(await call(OTHER, 'GET', '/members'), 404, 'NOT_FOUND');
    const inside = await call(MANAGER, 'GET', '/contacts');
    expect(inside.body.data?.contacts).toContainEqual({ userId: OTHER, fullName: 'Quản lý Đống Đa', role: 'MANAGER' });
    error(await call(TENANT, 'GET', '/contacts'), 404, 'NOT_FOUND');
    error(await call(GUEST, 'GET', '/contacts'), 404, 'NOT_FOUND');
    error(await call(LOCKED, 'GET', '/contacts'), 401, 'UNAUTHENTICATED');
  });

  it.each([TENANT, LOCKED, BOSS, 999])('TEAM-19: adding ineligible user %i is VALIDATION_FAILED', async target => {
    const response = await add(target);
    error(response, 400, 'VALIDATION_FAILED');
    expect(response.body.error?.fields).toEqual({ userId: 'Chỉ thêm được quản lý đang hoạt động' });
    expect(db.$executeRaw).not.toHaveBeenCalled(); expect(published).toHaveLength(0);
  });

  it('TEAM-19: the Boss cannot be removed', async () => {
    const response = await remove(BOSS);
    error(response, 400, 'VALIDATION_FAILED');
    expect(response.body.error?.fields).toEqual({ userId: 'Không thể xóa Boss khỏi nhóm' });
    expect(db.teamGroupMember.updateMany).not.toHaveBeenCalled();
  });

  it('TEAM-01/19: removing a manager blocks every GROUP path while tasks and their BOT_DM remain available', async () => {
    seedMessage();
    const photo = seedMessage({ imageAssetId: 'retained-team-photo' });
    const payload: TaskProposalPayload = { type: 'proposal', action: 'CREATE', senderId: MANAGER,
      assigneeId: MANAGER, assigneeName: users.get(MANAGER)!.fullName, title: 'Việc chưa xác nhận',
      repeat: 'NONE', buildingId: null, buildingCode: null, dueDate: null };
    const card = seedMessage({ kind: 'TASK_PROPOSAL', senderId: null, sender: null,
      payload: payload as unknown as Prisma.JsonValue, body: taskProposalText(payload), proposalState: 'PENDING' });
    const privateMessage = seedMessage({ threadId: BOT_DM, kind: 'BOT', senderId: null, sender: null, body: 'Nhắc việc riêng' });
    expect((await remove()).status).toBe(200);
    const listing = await call(MANAGER, 'GET', '/threads');
    expect(listing.status).toBe(200);
    expect(listing.body.data?.threads).toEqual([expect.objectContaining({ id: BOT_DM, kind: 'BOT_DM' })]);
    for (const [method, path, body] of [
      ['GET', `/threads/${GROUP}/messages`], ['POST', '/messages', { body: 'Không được gửi' }],
      ['POST', `/threads/${GROUP}/read`], ['POST', '/photo-sign'], ['GET', `/messages/${photo.id}/image`],
      ['POST', `/proposals/${card.id}/confirm`], ['POST', `/proposals/${card.id}/cancel`], ['GET', '/members'],
    ] as const) error(await call(MANAGER, method, path, body), 404, 'NOT_FOUND');
    expect(messages.find(row => row.id === card.id)?.proposalState).toBe('PENDING');
    expect(messages.some(row => row.body === 'Không được gửi')).toBe(false);
    const taskList = await call(MANAGER, 'GET', '/api/v1/staff/tasks');
    expect(taskList.status).toBe(200);
    expect(taskList.body.data?.tasks).toEqual([expect.objectContaining({ id: 1, assigneeId: MANAGER })]);
    const privateHistory = await call(MANAGER, 'GET', `/threads/${BOT_DM}/messages`);
    expect(privateHistory.status).toBe(200);
    expect(privateHistory.body.data?.messages).toEqual([expect.objectContaining({ id: privateMessage.id })]);
    expect((await call(BOSS, 'GET', `/threads/${GROUP}/messages`)).status).toBe(200);
    expect(memberships.has(BOSS)).toBe(false);
  });

  it('TEAM-19: send rechecks GROUP membership in its write transaction', async () => {
    db.teamGroupMember.findFirst.mockImplementationOnce(async ({ where }) => {
      const row = { ...memberships.get(where.userId)! };
      memberships.get(where.userId)!.isActive = false;
      return row;
    });
    error(await call(MANAGER, 'POST', '/messages', { body: 'Tin bị chặn ở lần kiểm tra hai' }), 404, 'NOT_FOUND');
    expect(db.teamGroupMember.findFirst).toHaveBeenCalledTimes(2);
    expect(db.teamMessage.create).not.toHaveBeenCalled();
    expect(published).toHaveLength(0);
  });

  it('TEAM-19: re-added manager sees messages from before removal and during their absence', async () => {
    const old = seedMessage({ body: 'Tin trước khi xóa' });
    expect((await remove()).status).toBe(200);
    const during = seedMessage({ senderId: BOSS, sender: { fullName: 'Boss' }, body: 'Tin lúc vắng mặt' });
    expect((await add(MANAGER)).status).toBe(200);
    const history = await call(MANAGER, 'GET', `/threads/${GROUP}/messages`);
    expect(history.status).toBe(200);
    expect(history.body.data?.messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: old.id, body: old.body }), expect.objectContaining({ id: during.id, body: during.body }),
    ]));
    expect(memberships.size).toBe(3);
  });

  it('A-52/TEAM-19: members see active members; only the Boss sees active manager candidates', async () => {
    const members: MemberView[] = [
      { userId: BOSS, fullName: 'Boss', role: 'BOSS' }, { userId: MANAGER, fullName: 'Quản lý Cầu Giấy', role: 'MANAGER' },
    ];
    const manager = await call(MANAGER, 'GET', '/members');
    expect(manager.status).toBe(200); expect(manager.body.data).toEqual({ members });
    expect(manager.body.data).not.toHaveProperty('candidates');
    const boss = await call(BOSS, 'GET', '/members');
    expect(boss.status).toBe(200);
    expect(boss.body.data).toEqual({ members, candidates: [
      { userId: OTHER, fullName: 'Quản lý Đống Đa', role: 'MANAGER' },
      { userId: NEW_MANAGER, fullName: 'Quản lý mới', role: 'MANAGER' },
    ] });
    expect(boss.body.data?.members).not.toContainEqual(expect.objectContaining({ userId: LOCKED }));
  });

  it('TEAM-01/19: tenant and guest cannot list or change membership; missing token is 401', async () => {
    error(await call(null, 'GET', '/members'), 401, 'UNAUTHENTICATED');
    for (const actor of [TENANT, GUEST]) {
      error(await call(actor, 'GET', '/members'), 404, 'NOT_FOUND');
      error(await add(OTHER, actor), 404, 'NOT_FOUND');
      error(await remove(MANAGER, actor), 404, 'NOT_FOUND');
    }
  });

  it.each(['0', '-1', 'abc', '1.5'])('TEAM-19: invalid member id %s is rejected by TeamIdParams', async id => {
    error(await call(BOSS, 'POST', `/members/${id}`), 400, 'VALIDATION_FAILED');
    error(await call(BOSS, 'POST', `/members/${id}/remove`), 400, 'VALIDATION_FAILED');
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it.each(['add', 'remove'] as const)('TEAM-17/19: failed group line after %s retains membership change and logs no name', async operation => {
    const target = operation === 'add' ? OTHER : MANAGER;
    const name = users.get(target)!.fullName;
    db.teamMessage.create.mockRejectedValueOnce(Object.assign(new Error(`Provider leaked ${name}`), { name: 'GroupPostError' }));
    const response = operation === 'add' ? await add(target) : await remove(target);
    expect(response.status).toBe(200);
    expect(memberships.get(target)?.isActive).toBe(operation === 'add');
    expect(groupLines()).toHaveLength(0); expect(published).toHaveLength(0);
    expect(logged).toEqual([JSON.stringify(['GroupPostError'])]);
    expect(logged.join('\n')).not.toContain(name);
    expect(logged.join('\n')).not.toContain('Provider leaked');
    expect(tasks).toHaveLength(1);
  });
});
