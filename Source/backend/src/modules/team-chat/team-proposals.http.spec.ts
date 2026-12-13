import { ConflictException, type INestApplication, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Prisma, Role, Task } from '@prisma/client';
import type { Subscription } from 'rxjs';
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
import * as viewingAssignment from '../viewings/viewing-assignment.js';
import { TeamChatEvents, type TeamChatEvent, type TeamMessageView } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatModule } from './team-chat.module.js';
import type { TeamMessageRow } from './team-message-view.js';
import { PROPOSAL_TTL_MS } from './team-proposals.service.js';
import { GROUP_POST_MAX, GROUP_POST_SUFFIX, type GroupPostPayload, type TaskChanges, type TaskProposalPayload, type ViewingAssignmentPayload, taskProposalText } from './team-text.js';

const ROOT = '/api/v1/staff/team';
const BOSS = 1;
const MANAGER = 2;
const OTHER = 3;
const TENANT = 4;
const GROUP = 100;
const PRIVATE = 101;
const BOSS_PRIVATE = 102;
const NOW = new Date('2026-12-08T02:00:00Z');
const TITLE = 'Sửa vòi P302';

interface UserRow { id: number; role: Role; fullName: string; isActive: boolean; mustChangePassword: boolean; passwordHash: string }
interface BuildingRow { id: number; code: string; managerId: number; isActive: boolean }
let users: Map<number, UserRow>;
let buildings: BuildingRow[];
let messages: TeamMessageRow[];
let tasks: Task[];
let inquiries: { id: number; recipientId: number; taskId: number | null; status: 'PENDING' | 'HANDLED' }[];
let inTransaction = false;
let isolation: string | undefined;
let queue = Promise.resolve();
const committed = new Set<string>();
const trace: string[] = [];
const published: TeamChatEvent[] = [];
const logged: string[] = [];

function matches(row: unknown, predicate: unknown): boolean {
  if (predicate === undefined) return true;
  if (predicate instanceof Date) return row instanceof Date && row.getTime() === predicate.getTime();
  if (predicate === null || typeof predicate !== 'object') return row === predicate;
  return Object.entries(predicate).every(([key, value]) => {
    if (key === 'in') return (value as unknown[]).includes(row);
    if (key === 'lt') return row instanceof Date ? value instanceof Date && row < value : typeof row === 'number' && typeof value === 'number' && row < value;
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}
const stateKey = (row: Pick<TeamMessageRow, 'id' | 'proposalState'>) => `${row.id}:${row.proposalState}`;
const rememberCommit = () => messages.forEach(row => committed.add(stateKey(row)));
const json = (value: unknown): Prisma.JsonValue => value == null ? null : JSON.parse(JSON.stringify(value)) as Prisma.JsonValue;

function seedMessage(overrides: Partial<TeamMessageRow> = {}): TeamMessageRow {
  const row: TeamMessageRow = { id: Math.max(0, ...messages.map(row => row.id)) + 1, threadId: GROUP,
    kind: 'BOT', senderId: null, sender: null, body: 'Thẻ đề xuất', payload: null, proposalState: null,
    imageAssetId: null, imageDeletedAt: null, createdAt: new Date(), ...overrides };
  messages.push(row);
  if (!inTransaction) committed.add(stateKey(row));
  return row;
}
function seedTask(overrides: Partial<Task> = {}): Task {
  const row: Task = { id: tasks.length + 1, title: TITLE, assigneeId: MANAGER, createdById: MANAGER,
    buildingId: 10, repeat: 'NONE', dueDate: null, doneAt: null, isActive: true, sourceMessageId: null,
    createdAt: new Date(), updatedAt: new Date(), ...overrides };
  tasks.push(row); return row;
}
function createCard(senderId = BOSS, overrides: Partial<Extract<TaskProposalPayload, { action: 'CREATE' }>> = {}) {
  const payload: TaskProposalPayload = { type: 'proposal', action: 'CREATE', senderId, assigneeId: MANAGER,
    assigneeName: 'Tên cũ trong thẻ', title: TITLE, repeat: 'NONE', buildingId: 10, buildingCode: 'CG01', dueDate: null, ...overrides };
  return seedMessage({ kind: 'TASK_PROPOSAL', payload: json(payload), body: taskProposalText(payload), proposalState: 'PENDING' });
}
function changeCard(current: Task, changes: TaskChanges, stop = false, senderId = MANAGER) {
  const dueDate = current.dueDate?.toISOString().slice(0, 10) ?? null;
  const buildingCode = buildings.find(row => row.id === current.buildingId)?.code ?? null;
  const payload: TaskProposalPayload = { type: 'proposal', action: 'CHANGE', senderId, taskId: current.id,
    assigneeId: current.assigneeId, assigneeName: users.get(current.assigneeId)!.fullName,
    title: changes.title ?? current.title, repeat: current.repeat,
    buildingId: changes.buildingId === undefined ? current.buildingId : changes.buildingId,
    buildingCode, dueDate: changes.dueDate === undefined ? dueDate : changes.dueDate, changes,
    before: { title: current.title, buildingId: current.buildingId, buildingCode, dueDate }, ...(stop ? { stop: true } : {}) };
  return seedMessage({ kind: 'TASK_PROPOSAL', payload: json(payload), body: taskProposalText(payload), proposalState: 'PENDING' });
}
function groupPostCard(text = 'Chào mọi người!') {
  const payload: GroupPostPayload = { type: 'group_post', senderId: BOSS, text, replyTo: 99 };
  return seedMessage({ threadId: BOSS_PRIVATE, kind: 'TASK_PROPOSAL', payload: json(payload), body: text, proposalState: 'PENDING' });
}
function assignmentCard(visitAt = '2026-12-12T03:00:00.000Z') {
  const payload: ViewingAssignmentPayload = { type: 'viewing_assignment', senderId: MANAGER,
    viewingId: 43, expectedAssigneeId: MANAGER, assigneeId: OTHER, assigneeName: users.get(OTHER)!.fullName,
    roomCode: '601', buildingName: 'Hoàng Mai', visitAt, visitDate: null, timeSlot: null };
  return seedMessage({ kind: 'TASK_PROPOSAL', payload: json(payload), proposalState: 'PENDING' });
}
function taskRecord(row: Task) {
  const user = users.get(row.assigneeId)!;
  const building = buildings.find(building => building.id === row.buildingId);
  return { ...row, assignee: { fullName: user.fullName, role: user.role, isActive: user.isActive },
    building: building ? { code: building.code } : null, completions: [] };
}
function lock(sql: TemplateStringsArray, id?: number) {
  expect(inTransaction).toBe(true);
  const text = sql.join('');
  if (text.includes('pg_advisory_xact_lock_shared')) trace.push('mapping');
  else trace.push(text.includes('FROM tasks') ? `task-lock:${id}` : `user-lock:${id}`);
  return [];
}

// All Prisma edges return Promises; business services, guards, pipes, filters and events are real.
const db = {
  user: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => users.get(where.id) ?? null),
    findFirst: vi.fn(async ({ where }: { where: unknown }) => {
      trace.push('member');
      const user = [...users.values()].find(user => matches(user, where));
      return user ? { ...user } : null;
    }),
  },
  building: {
    findMany: vi.fn(async ({ where }: { where: unknown }) => buildings.filter(row => matches(row, where))),
    findFirst: vi.fn(async ({ where }: { where: unknown }) => buildings.find(row => matches(row, where)) ?? null),
  },
  teamGroupMember: { findFirst: vi.fn(async ({ where }: { where: { userId: number; isActive: boolean } }) => {
    const user = users.get(where.userId);
    return user?.role === 'MANAGER' && user.isActive && where.isActive ? { userId: user.id, isActive: true } : null;
  }) },
  teamThread: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => where.id === GROUP
      ? { id: GROUP, kind: 'GROUP', userId: null } : where.id === PRIVATE ? { id: PRIVATE, kind: 'BOT_DM', userId: OTHER }
        : where.id === BOSS_PRIVATE ? { id: BOSS_PRIVATE, kind: 'BOT_DM', userId: BOSS } : null),
    findFirst: vi.fn(async ({ where }: { where: { kind: string; userId?: number } }) =>
      where.kind === 'GROUP' ? { id: GROUP }
        : where.kind === 'BOT_DM' && where.userId === OTHER ? { id: PRIVATE } : null),
  },
  teamMessage: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => structuredClone(messages.find(row => row.id === where.id) ?? null)),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: number } }) => {
      const row = messages.find(row => row.id === where.id);
      if (!row) throw new Error('Missing fixture message');
      return structuredClone(row);
    }),
    findMany: vi.fn(async ({ where, take }: { where: unknown; take: number }) => {
      expect(isolation).toBe('RepeatableRead'); trace.push('history');
      return messages.filter(row => matches(row, where)).sort((a, b) => b.id - a.id).slice(0, take).map(row => structuredClone(row));
    }),
    updateMany: vi.fn(async ({ where, data }: { where: unknown; data: { proposalState: TeamMessageRow['proposalState'] } }) => {
      // A write inside the history RR transaction must fail this fixture, rather than hide the serialization risk.
      expect(isolation).not.toBe('RepeatableRead');
      trace.push(inTransaction ? `claim:${data.proposalState}` : 'expire:outside');
      const found = messages.filter(row => matches(row, where));
      for (const row of found) row.proposalState = data.proposalState;
      if (!inTransaction) rememberCommit();
      return { count: found.length };
    }),
    create: vi.fn(async ({ data }: { data: Prisma.TeamMessageUncheckedCreateInput }) => {
      expect(inTransaction).toBe(true); trace.push('bot:insert');
      return structuredClone(seedMessage({ threadId: data.threadId, kind: data.kind, senderId: data.senderId ?? null,
        body: data.body ?? null, payload: json(data.payload), proposalState: data.proposalState ?? null }));
    }),
  },
  publicInquiry: {
    updateMany: vi.fn(async ({ where, data }: { where: unknown; data: { recipientId: number; taskId: number } }) => {
      expect(inTransaction).toBe(true);
      const found = inquiries.filter(row => matches(row, where));
      for (const row of found) Object.assign(row, data);
      return { count: found.length };
    }),
  },
  task: {
    findUnique: vi.fn(async ({ where }: { where: { id: number } }) => {
      const row = tasks.find(row => row.id === where.id); return row ? taskRecord(row) : null;
    }),
    create: vi.fn(async ({ data }: { data: Prisma.TaskUncheckedCreateInput }) => {
      expect(inTransaction).toBe(true); trace.push('task:insert');
      if (data.sourceMessageId != null && tasks.some(row => row.sourceMessageId === data.sourceMessageId)) {
        throw Object.assign(new Error('Duplicate card source'), { code: 'P2002', meta: { target: ['source_message_id'] } });
      }
      const dueDate = data.dueDate == null ? null : new Date(data.dueDate instanceof Date ? data.dueDate.getTime() : data.dueDate);
      return { ...seedTask({ title: data.title, assigneeId: data.assigneeId, createdById: data.createdById,
        repeat: data.repeat, dueDate, buildingId: data.buildingId ?? null, sourceMessageId: data.sourceMessageId ?? null }) };
    }),
    updateMany: vi.fn(async ({ where, data }: { where: unknown; data: Prisma.TaskUncheckedUpdateManyInput }) => {
      expect(inTransaction).toBe(true); trace.push('task:update');
      const found = tasks.filter(row => matches(row, where));
      for (const row of found) Object.assign(row, data);
      return { count: found.length };
    }),
  },
  $queryRaw: vi.fn(async (sql: TemplateStringsArray, id?: number) => lock(sql, id)),
  $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>, options?: { isolationLevel?: string }) => {
    // Serialize fake transactions for the parallel HTTP contract; this does not simulate PostgreSQL row locks.
    const previous = queue;
    let release!: () => void;
    queue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    const before = structuredClone({ messages, tasks, inquiries });
    inTransaction = true; isolation = options?.isolationLevel;
    trace.push(isolation === 'RepeatableRead' ? 'begin:RR' : 'begin');
    try {
      const result = await work(db);
      rememberCommit(); trace.push('commit'); return result;
    } catch (error) {
      messages = before.messages; tasks = before.tasks; inquiries = before.inquiries;
      trace.push('rollback'); throw error;
    } finally { inTransaction = false; isolation = undefined; release(); }
  }),
  // A-48: no auditLog delegate; an accidental audit write fails the request.
};

describe('BE-TEAM-07 proposals over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let subscription: Subscription;
  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-team-proposals-secret-0123456789');
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({}), PrismaModule, TeamChatModule],
      providers: [TokenService, { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: MustChangePasswordGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
    }).overrideProvider(PrismaService).useValue(db).overrideProvider(ANTHROPIC_CLIENT).useValue(null)
      .overrideProvider(TeamChatGateway).useValue({}).overrideProvider(ManagerChatGateway).useValue({}).compile();
    app = moduleRef.createNestApplication(); configureApp(app); await app.init();
    tokens = moduleRef.get(TokenService);
    subscription = moduleRef.get(TeamChatEvents).changes.subscribe(event => {
      if (event.type !== 'read') expect(committed.has(stateKey(event.message))).toBe(true);
      published.push(event); trace.push(`event:${event.type}`);
    });
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      const capture = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
      vi.spyOn(Logger.prototype, level).mockImplementation(capture);
      vi.spyOn(Logger, level).mockImplementation(capture);
    }
  });
  beforeEach(() => {
    vi.clearAllMocks(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    users = new Map(([
      [BOSS, 'BOSS', 'Boss'], [MANAGER, 'MANAGER', 'Quản lý Cầu Giấy'], [OTHER, 'MANAGER', 'Quản lý Đống Đa'], [TENANT, 'TENANT', 'Khách thuê'],
    ] as const).map(([id, role, fullName]) => [id, { id, role, fullName, isActive: true, mustChangePassword: false, passwordHash: `proposal-hash-${id}` }]));
    buildings = [{ id: 10, code: 'CG01', managerId: MANAGER, isActive: true }, { id: 11, code: 'CG02', managerId: MANAGER, isActive: true }];
    messages = []; tasks = []; inquiries = []; inTransaction = false; isolation = undefined; queue = Promise.resolve();
    committed.clear(); trace.length = 0; published.length = 0; logged.length = 0;
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => { subscription?.unsubscribe(); await app?.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  type Body = { data?: { message?: TeamMessageView; messages?: TeamMessageView[] }; error?: { code: string; fields?: Record<string, string> } };
  async function request(actor: number | null, method: string, path: string) {
    const headers: Record<string, string> = {};
    if (actor !== null) headers.Authorization = `Bearer ${await tokens.signAccessToken(users.get(actor)!)}`;
    const result = await inProcessHttp(app, method, ROOT + path, undefined, headers);
    return { ...result, body: result.body as Body };
  }
  const act = (actor: number | null, action: 'confirm' | 'cancel', id: number | string) => request(actor, 'POST', `/proposals/${id}/${action}`);
  const notices = () => messages.filter(row => row.kind === 'BOT');
  const cardById = (id: number) => messages.find(row => row.id === id)!;

  describe('viewing assignment', () => {
    afterEach(() => vi.mocked(viewingAssignment.assignViewing).mockRestore());
    beforeEach(() => {
      vi.spyOn(viewingAssignment, 'assignViewing').mockResolvedValue({
        viewingId: 43, responsibleId: MANAGER, responsibleName: users.get(MANAGER)!.fullName,
        assigneeId: OTHER, assigneeName: users.get(OTHER)!.fullName, roomCode: '601', buildingName: 'Hoàng Mai',
        visitAt: new Date('2026-12-12T03:00:00Z'), visitDate: null, timeSlot: null,
      });
    });

    it('only the requester can confirm and repeated confirmation sends one group post and one private reminder', async () => {
      const card = assignmentCard();
      expect((await act(OTHER, 'confirm', card.id)).status).toBe(404);
      expect(viewingAssignment.assignViewing).not.toHaveBeenCalled();
      expect((await act(MANAGER, 'confirm', card.id)).status).toBe(200);
      expect((await act(MANAGER, 'confirm', card.id)).status).toBe(409);
      expect(viewingAssignment.assignViewing).toHaveBeenCalledExactlyOnceWith(db, expect.objectContaining({ id: MANAGER }), 43, OTHER, MANAGER);
      expect(cardById(card.id).proposalState).toBe('CONFIRMED');
      expect(tasks).toHaveLength(0);
      expect(notices().map(row => row.threadId).sort()).toEqual([GROUP, PRIVATE]);
      const payload = { type: 'viewing_assigned', viewingId: 43, assigneeId: OTHER, proposalId: card.id };
      for (const notice of notices()) {
        expect(notice.payload).toMatchObject(payload);
        expect(notice.body).toContain('/ql/lich-hen?id=43');
      }
      expect(published.map(event => event.type)).toEqual(['proposal', 'message', 'message']);
    });

    it('requires a fresh card after rescheduling the viewing', async () => {
      const card = assignmentCard('2026-12-12T04:00:00.000Z');
      expect((await act(MANAGER, 'confirm', card.id)).status).toBe(409);
      expect(cardById(card.id).proposalState).toBe('PENDING');
      expect(notices()).toHaveLength(0);
    });

    it('keeps a stale viewing card pending without either notification', async () => {
      const card = assignmentCard();
      vi.mocked(viewingAssignment.assignViewing).mockRejectedValueOnce(new ConflictException('CONFLICT_STATE'));
      expect((await act(MANAGER, 'confirm', card.id)).status).toBe(409);
      expect(cardById(card.id).proposalState).toBe('PENDING');
      expect(notices()).toHaveLength(0);
      expect(published).toHaveLength(0);
    });
  });

  it('TEAM-04/10: confirm CREATE creates one task linked to the card, then publishes and posts after commit', async () => {
    const card = createCard(); users.get(MANAGER)!.fullName = 'Quản lý tên mới';
    const response = await act(BOSS, 'confirm', card.id);
    expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('no-store');
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ sourceMessageId: card.id, createdById: BOSS, assigneeId: MANAGER, title: TITLE });
    expect(cardById(card.id).proposalState).toBe('CONFIRMED');
    expect(response.body.data!.message).toMatchObject({ id: card.id, proposalState: 'CONFIRMED', mine: false });
    expect(notices().map(row => row.body)).toEqual([`Đã giao: ${TITLE} cho @Quản lý tên mới`]);
    expect(published.map(event => event.type)).toEqual(['proposal', 'message']);
    expect(trace.indexOf('mapping')).toBeLessThan(trace.indexOf('claim:CONFIRMED'));
    expect(trace.indexOf('claim:CONFIRMED')).toBeLessThan(trace.indexOf('task:insert'));
    expect(trace.indexOf('task:insert')).toBeLessThan(trace.indexOf('commit'));
    expect(trace.indexOf('commit')).toBeLessThan(trace.indexOf('event:proposal'));
  });

  it('TEAM-10: second confirm returns CONFLICT_STATE and leaves one task and one line', async () => {
    const card = createCard(); expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    const second = await act(BOSS, 'confirm', card.id);
    expect(second.status).toBe(409); expect(second.body.error!.code).toBe('CONFLICT_STATE');
    expect(tasks).toHaveLength(1); expect(notices()).toHaveLength(1);
    expect(published.filter(event => event.type === 'proposal')).toHaveLength(1);
  });

  it('TEAM-10: two concurrent confirmations have one winner', async () => {
    const card = createCard();
    const responses = await Promise.all([act(BOSS, 'confirm', card.id), act(BOSS, 'confirm', card.id)]);
    expect(responses.map(result => result.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(tasks).toHaveLength(1); expect(notices()).toHaveLength(1);
  });

  it('INQ-04: two Boss proposals for one inquiry transfer the original and create only the winning task', async () => {
    inquiries.push({ id: 73, recipientId: BOSS, taskId: null, status: 'PENDING' });
    const cards = [MANAGER, OTHER].map(assigneeId => createCard(BOSS, { inquiryId: 73, assigneeId, buildingId: null, buildingCode: null }));
    cards[0].threadId = BOSS_PRIVATE;
    expect(cards[0].body).toContain('#73');
    const results = await Promise.all(cards.map(card => act(BOSS, 'confirm', card.id)));
    expect(results.map(r => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(tasks).toHaveLength(1);
    expect(inquiries[0]).toEqual({ id: 73, recipientId: tasks[0].assigneeId, taskId: tasks[0].id, status: 'PENDING' });
    expect(messages.filter(message => message.kind === 'BOT')).toEqual(expect.arrayContaining([
      expect.objectContaining({ threadId: GROUP, payload: { type: 'public_inquiry', inquiryId: 73, recipientId: tasks[0].assigneeId } }),
    ]));
    expect(cards.map(card => cardById(card.id).proposalState)).toEqual(expect.arrayContaining(['CONFIRMED', 'PENDING']));
    expect(db.teamGroupMember.findFirst).not.toHaveBeenCalled();
  });

  it.each(['handled', 'wrong owner', 'already linked'] as const)('INQ-04: rolls back task and card when inquiry is %s', async kind => {
    inquiries.push({ id: 74, recipientId: kind === 'wrong owner' ? OTHER : BOSS,
      taskId: kind === 'already linked' ? 99 : null, status: kind === 'handled' ? 'HANDLED' : 'PENDING' });
    const card = createCard(BOSS, { inquiryId: 74 });
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(409);
    expect(cardById(card.id).proposalState).toBe('PENDING');
    expect(tasks).toHaveLength(0); expect(published).toHaveLength(0);
  });

  it('INQ-04: only Boss can transfer and the recipient must be a manager', async () => {
    inquiries.push({ id: 75, recipientId: BOSS, taskId: null, status: 'PENDING' });
    for (const actor of [BOSS, MANAGER]) {
      const card = createCard(actor, { inquiryId: 75, assigneeId: actor, buildingId: null, buildingCode: null });
      expect((await act(actor, 'confirm', card.id)).status).toBe(403);
      expect(cardById(card.id).proposalState).toBe('PENDING');
    }
    expect(tasks).toHaveLength(0);
    expect(inquiries[0].recipientId).toBe(BOSS);
  });

  it('INQ-04: cancelling a handoff leaves the Boss responsible', async () => {
    inquiries.push({ id: 76, recipientId: BOSS, taskId: null, status: 'PENDING' });
    const card = createCard(BOSS, { inquiryId: 76 });
    expect((await act(BOSS, 'cancel', card.id)).status).toBe(200);
    expect(inquiries[0]).toEqual({ id: 76, recipientId: BOSS, taskId: null, status: 'PENDING' });
    expect(tasks).toHaveLength(0);
  });

  it.each(['confirm', 'cancel'] as const)('A-43: another member or the Boss gets 404 on %s', async action => {
    const card = createCard(MANAGER);
    for (const actor of [OTHER, BOSS]) {
      const response = await act(actor, action, card.id);
      expect(response.status).toBe(404); expect(response.body.error!.code).toBe('NOT_FOUND');
    }
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(tasks).toHaveLength(0); expect(published).toHaveLength(0);
  });

  it.each(['locked assignee', 'changed manager', 'inactive building'])('TEAM-11/12: %s is rechecked before claim', async kind => {
    const card = createCard();
    if (kind === 'locked assignee') users.get(MANAGER)!.isActive = false;
    else if (kind === 'changed manager') buildings[0].managerId = OTHER;
    else buildings[0].isActive = false;
    const response = await act(BOSS, 'confirm', card.id);
    expect(response.status).toBe(kind === 'locked assignee' ? 403 : 400);
    expect(response.body.error!.code).toBe(kind === 'locked assignee' ? 'FORBIDDEN' : 'VALIDATION_FAILED');
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(tasks).toHaveLength(0); expect(published).toHaveLength(0);
    expect(trace).not.toContain('claim:CONFIRMED');
  });

  it('TEAM-13: CHANGE applies only the requested fields and retains newer title/building values', async () => {
    const current = seedTask({ id: 51 }); const card = changeCard(current, { dueDate: '2026-12-20' });
    current.title = 'Tên đã sửa ở trang Việc'; current.buildingId = 11;
    const response = await act(MANAGER, 'confirm', card.id);
    expect(response.status).toBe(200);
    expect(tasks[0]).toMatchObject({ title: 'Tên đã sửa ở trang Việc', buildingId: 11, dueDate: new Date('2026-12-20') });
    expect(cardById(card.id).proposalState).toBe('CONFIRMED');
    expect(notices().map(row => row.body)).toEqual(['Đã cập nhật: Tên đã sửa ở trang Việc']);
    expect(trace.indexOf(`task-lock:${current.id}`)).toBeLessThan(trace.indexOf('claim:CONFIRMED'));
    expect(trace.indexOf('claim:CONFIRMED')).toBeLessThan(trace.indexOf('task:update'));
  });

  it('TEAM-13: stop card stops the task and posts the stop line', async () => {
    const current = seedTask(); const card = changeCard(current, {}, true);
    current.title = 'Tên mới trước khi dừng';
    expect((await act(MANAGER, 'confirm', card.id)).status).toBe(200);
    expect(tasks[0].isActive).toBe(false); expect(notices().map(row => row.body)).toEqual(['Đã dừng: Tên mới trước khi dừng']);
  });

  it('TEAM-10: task stopped meanwhile conflicts and keeps the card PENDING', async () => {
    const current = seedTask(); const card = changeCard(current, { title: 'Sửa cửa' }); current.isActive = false;
    const response = await act(MANAGER, 'confirm', card.id);
    expect(response.status).toBe(409); expect(response.body.error!.code).toBe('CONFLICT_STATE');
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(published).toHaveLength(0); expect(notices()).toHaveLength(0);
  });

  it('TEAM-10: a zero-row task write rolls back the claimed card', async () => {
    const current = seedTask(); const card = changeCard(current, { title: 'Sửa cửa' });
    db.task.updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await act(MANAGER, 'confirm', card.id)).status).toBe(409);
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(tasks[0].title).toBe(TITLE); expect(published).toHaveLength(0);
  });

  it('TEAM-10: source_message_id uniqueness is the final guard and rolls the card back', async () => {
    const card = createCard(); seedTask({ sourceMessageId: card.id });
    const response = await act(BOSS, 'confirm', card.id);
    expect(response.status).toBe(409); expect(response.body.error!.code).toBe('CONFLICT_STATE');
    expect(tasks).toHaveLength(1); expect(cardById(card.id).proposalState).toBe('PENDING'); expect(published).toHaveLength(0);
  });

  it('TEAM-10: cancel publishes CANCELLED without checking task fields or posting a line', async () => {
    const card = createCard(MANAGER); users.get(MANAGER)!.fullName = 'Tên mới'; buildings[0].isActive = false;
    const response = await act(MANAGER, 'cancel', card.id);
    expect(response.status).toBe(200); expect(response.body.data!.message!.proposalState).toBe('CANCELLED');
    expect(cardById(card.id).proposalState).toBe('CANCELLED'); expect(tasks).toHaveLength(0); expect(notices()).toHaveLength(0);
    expect(published.map(event => event.type)).toEqual(['proposal']); expect(db.$queryRaw).not.toHaveBeenCalled();
    expect((await act(MANAGER, 'cancel', card.id)).status).toBe(409);
    expect((await act(MANAGER, 'confirm', card.id)).status).toBe(409);
  });

  it('TEAM-10: cancel after confirm returns conflict without another event or line', async () => {
    const card = createCard(); await act(BOSS, 'confirm', card.id);
    expect((await act(BOSS, 'cancel', card.id)).status).toBe(409);
    expect(cardById(card.id).proposalState).toBe('CONFIRMED'); expect(tasks).toHaveLength(1);
    expect(notices()).toHaveLength(1); expect(published).toHaveLength(2);
  });

  it.each(['confirm', 'cancel'] as const)('A-43: 24 h + 1 ms %s commits EXPIRED and publishes before returning 409', async action => {
    const card = createCard(); vi.setSystemTime(new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1));
    const response = await act(BOSS, action, card.id);
    expect(response.status).toBe(409); expect(response.body.error!.code).toBe('CONFLICT_STATE');
    expect(cardById(card.id).proposalState).toBe('EXPIRED');
    expect(published).toHaveLength(1); expect(published[0]).toMatchObject({ type: 'proposal', message: { id: card.id, proposalState: 'EXPIRED' } });
    expect(tasks).toHaveLength(0); expect(notices()).toHaveLength(0);
  });

  it('A-43: exactly 24 hours is still confirmable', async () => {
    const card = createCard(); vi.setSystemTime(new Date(NOW.getTime() + 24 * 60 * 60 * 1000));
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    expect(cardById(card.id).proposalState).toBe('CONFIRMED'); expect(tasks).toHaveLength(1);
    expect(PROPOSAL_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('A-43: history expires stale cards outside RepeatableRead and keeps the exact boundary PENDING', async () => {
    const stale = createCard(); stale.createdAt = new Date(NOW.getTime() - 24 * 60 * 60 * 1000 - 1);
    const boundary = createCard(); boundary.createdAt = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    const response = await request(OTHER, 'GET', `/threads/${GROUP}/messages`);
    expect(response.status).toBe(200);
    expect(cardById(stale.id).proposalState).toBe('EXPIRED'); expect(cardById(boundary.id).proposalState).toBe('PENDING');
    expect(response.body.data!.messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: stale.id, proposalState: 'EXPIRED' }), expect.objectContaining({ id: boundary.id, proposalState: 'PENDING' }),
    ]));
    expect(trace.indexOf('expire:outside')).toBeLessThan(trace.indexOf('begin:RR'));
    expect(notices()).toHaveLength(0);
  });

  it('TEAM-01/A-43: denied history cannot expire cards in a private thread or for a tenant', async () => {
    const stale = createCard(); stale.createdAt = new Date(NOW.getTime() - PROPOSAL_TTL_MS - 1);
    expect((await request(TENANT, 'GET', `/threads/${GROUP}/messages`)).status).toBe(404);
    expect((await request(MANAGER, 'GET', `/threads/${PRIVATE}/messages`)).status).toBe(404);
    expect(db.teamMessage.updateMany).not.toHaveBeenCalled(); expect(cardById(stale.id).proposalState).toBe('PENDING');
  });

  it('TEAM-17: a group post failure after confirm retains the task and logs only error name and card id', async () => {
    const card = createCard(); db.teamMessage.create.mockRejectedValueOnce(new Error(`private ${TITLE}`));
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    expect(tasks).toHaveLength(1); expect(cardById(card.id).proposalState).toBe('CONFIRMED');
    expect(published.map(event => event.type)).toEqual(['proposal']); expect(notices()).toHaveLength(0);
    expect(logged.join('\n')).toContain(`proposal ${card.id}: Error`); expect(logged.join('\n')).not.toContain(TITLE);
  });

  it.each(['TEXT', 'BOT'] as const)('TEAM-10: %s message id returns 404 for confirm and cancel', async kind => {
    const row = seedMessage({ kind, senderId: kind === 'TEXT' ? MANAGER : null });
    for (const action of ['confirm', 'cancel'] as const) expect((await act(BOSS, action, row.id)).status).toBe(404);
    expect(published).toHaveLength(0);
  });

  it('TEAM-01/10: authentication, id validation, missing cards and other payload/thread kinds are enforced', async () => {
    const card = createCard();
    expect((await act(null, 'confirm', card.id)).status).toBe(401);
    expect((await act(TENANT, 'confirm', card.id)).status).toBe(404);
    expect((await act(BOSS, 'confirm', 'abc')).status).toBe(400);
    expect((await act(BOSS, 'confirm', 999)).status).toBe(404);
    const otherPayload = seedMessage({ kind: 'TASK_PROPOSAL', proposalState: 'PENDING', payload: { type: 'group_post', senderId: BOSS } });
    expect((await act(BOSS, 'confirm', otherPayload.id)).status).toBe(404);
    const privateCard = createCard(); privateCard.threadId = PRIVATE;
    expect((await act(BOSS, 'confirm', privateCard.id)).status).toBe(404);
    expect(published).toHaveLength(0); expect(tasks).toHaveLength(0);
  });

  it('TEAM-15: confirm posts text with Boss suffix in GROUP once, atomically with the card and publishes after commit', async () => {
    const card = groupPostCard();
    const result = await act(BOSS, 'confirm', card.id);
    expect(result.status).toBe(200); expect(result.body.data!.message).toMatchObject({ id: card.id, proposalState: 'CONFIRMED', threadId: BOSS_PRIVATE });
    expect(cardById(card.id).proposalState).toBe('CONFIRMED');
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toMatchObject({ threadId: GROUP, kind: 'BOT', body: 'Chào mọi người! (Boss nhờ)', senderId: null,
      payload: { type: 'group_post', proposalId: card.id } });
    expect(tasks).toHaveLength(0); expect(published.map(event => event.type)).toEqual(['proposal', 'message']);
    expect(trace.filter(step => step === 'begin')).toHaveLength(1);
    expect(trace.indexOf('claim:CONFIRMED')).toBeLessThan(trace.indexOf('bot:insert'));
    expect(trace.indexOf('bot:insert')).toBeLessThan(trace.indexOf('commit'));
    expect(trace.indexOf('commit')).toBeLessThan(trace.indexOf('event:proposal'));
    expect(trace.indexOf('event:proposal')).toBeLessThan(trace.indexOf('event:message'));
    expect(published[0]).toMatchObject({ threadId: BOSS_PRIVATE }); expect(published[1]).toMatchObject({ threadId: GROUP });
  });

  it('TEAM-15: maximal Unicode draft plus suffix fits exactly 2000 characters without a title prefix', async () => {
    expect(GROUP_POST_MAX).toBe(1989); expect(GROUP_POST_SUFFIX).toBe(' (Boss nhờ)');
    const text = '😀'.repeat(1989); const card = groupPostCard(text);
    expect(card.body).toBe(text);
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    expect(notices()[0].body).toBe(text + ' (Boss nhờ)'); expect(Array.from(notices()[0].body!).length).toBe(2000);
  });

  it('TEAM-15/17: group insert failure rolls back the claim, retains PENDING and emits nothing', async () => {
    const text = 'Nội dung Boss chưa công khai'; const card = groupPostCard(text);
    db.teamMessage.create.mockRejectedValueOnce(new Error(text));
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(500);
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(notices()).toHaveLength(0);
    expect(published).toHaveLength(0); expect(trace).toContain('rollback');
    expect(logged.join('\n')).not.toContain(text);
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    expect(notices()).toHaveLength(1);
  });

  it('TEAM-15: second group-post confirmation conflicts and never posts twice', async () => {
    const card = groupPostCard(); expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    const second = await act(BOSS, 'confirm', card.id);
    expect(second.status).toBe(409); expect(second.body.error!.code).toBe('CONFLICT_STATE');
    expect(notices()).toHaveLength(1); expect(published).toHaveLength(2);
  });

  it('TEAM-15: concurrent group-post confirmations have one winner and one GROUP message', async () => {
    const card = groupPostCard();
    const results = await Promise.all([act(BOSS, 'confirm', card.id), act(BOSS, 'confirm', card.id)]);
    expect(results.map(result => result.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(notices()).toHaveLength(1); expect(published.map(event => event.type)).toEqual(['proposal', 'message']);
  });

  it('TEAM-15: cancel group-post draft changes only the private card', async () => {
    const card = groupPostCard(); expect((await act(BOSS, 'cancel', card.id)).status).toBe(200);
    expect(cardById(card.id).proposalState).toBe('CANCELLED'); expect(notices()).toHaveLength(0);
    expect(published).toHaveLength(1); expect(published[0]).toMatchObject({ type: 'proposal', threadId: BOSS_PRIVATE });
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(409);
    expect((await act(BOSS, 'cancel', card.id)).status).toBe(409);
  });

  it.each(['confirm', 'cancel'] as const)('A-43/TEAM-15: group-post %s at 24 h + 1 ms persists EXPIRED without posting', async action => {
    const card = groupPostCard(); vi.setSystemTime(new Date(NOW.getTime() + 86_400_001));
    const result = await act(BOSS, action, card.id);
    expect(result.status).toBe(409); expect(result.body.error!.code).toBe('CONFLICT_STATE');
    expect(cardById(card.id).proposalState).toBe('EXPIRED'); expect(notices()).toHaveLength(0);
    expect(published).toHaveLength(1); expect(published[0]).toMatchObject({ type: 'proposal', threadId: BOSS_PRIVATE });
  });

  it('A-43/TEAM-15: group-post draft exactly 24 hours old remains confirmable', async () => {
    const card = groupPostCard(); vi.setSystemTime(new Date(NOW.getTime() + 86_400_000));
    expect((await act(BOSS, 'confirm', card.id)).status).toBe(200);
    expect(cardById(card.id).proposalState).toBe('CONFIRMED'); expect(notices()).toHaveLength(1);
  });

  it('A-43/TEAM-15: reading Boss DM history expires only its stale group-post drafts outside RR', async () => {
    const stale = groupPostCard(); stale.createdAt = new Date(NOW.getTime() - 86_400_001);
    const current = groupPostCard();
    const group = createCard(); group.createdAt = new Date(NOW.getTime() - 86_400_001);
    expect((await request(BOSS, 'GET', `/threads/${BOSS_PRIVATE}/messages`)).status).toBe(200);
    expect(cardById(stale.id).proposalState).toBe('EXPIRED'); expect(cardById(current.id).proposalState).toBe('PENDING');
    expect(cardById(group.id).proposalState).toBe('PENDING'); expect(notices()).toHaveLength(0);
    expect(trace.indexOf('expire:outside')).toBeLessThan(trace.indexOf('begin:RR'));
  });

  it.each(['confirm', 'cancel'] as const)('TEAM-15: other managers or tenants cannot %s the Boss private card', async action => {
    const card = groupPostCard();
    for (const actor of [MANAGER, OTHER, TENANT]) {
      const result = await act(actor, action, card.id);
      expect(result.status).toBe(404); expect(result.body.error!.code).toBe('NOT_FOUND');
    }
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(notices()).toHaveLength(0); expect(published).toHaveLength(0);
  });

  it('TEAM-15: confirmation rechecks current Boss role before claiming a group-post card', async () => {
    const card = groupPostCard(); users.get(BOSS)!.role = 'MANAGER';
    const result = await act(BOSS, 'confirm', card.id);
    expect(result.status).toBe(403); expect(result.body.error!.code).toBe('FORBIDDEN');
    expect(cardById(card.id).proposalState).toBe('PENDING'); expect(notices()).toHaveLength(0); expect(published).toHaveLength(0);
  });
});
