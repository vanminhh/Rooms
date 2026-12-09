import { type INestApplication, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Role } from '@prisma/client';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { PrismaModule } from '../../common/prisma/prisma.module.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { ANTHROPIC_CLIENT } from '../chatbot/anthropic.provider.js';
import { TeamChatEvents, type TeamChatEvent } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatModule } from './team-chat.module.js';
import { TeamAssistantService } from './team-assistant.service.js';

// TEAM-01/03/05/06/15/18 HTTP contract. Real JWT/role guards, ValidationPipe, controller, service and error filter;
// only the database edge and the Cloudinary provider (fetch) are faked. The socket has its own spec.
const ROOT = '/api/v1/staff/team';
const BOSS = 1;
const MANAGER = 2;
const OTHER_MANAGER = 3;
const TENANT = 4;
const GUEST = 5;
const LOCKED_MANAGER = 6;
const GROUP = 100;
const OTHER_BOT_DM = 101;
const ASSET = 'team-asset-1';

interface UserRow { id: number; role: Role; isActive: boolean; mustChangePassword: boolean; passwordHash: string; fullName: string }
interface ThreadRow { id: number; kind: 'GROUP' | 'BOT_DM'; userId: number | null; botMemory?: Record<string, string> }
interface MessageRow {
  id: number; threadId: number; kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL'; senderId: number | null; body: string | null;
  imageAssetId: string | null; imageDeletedAt: Date | null; payload: unknown; proposalState: null; createdAt: Date;
}

let users: Map<number, UserRow>;
let groupMembers: Set<number>;
let threads: ThreadRow[];
let messages: MessageRow[];
let marks: Map<string, Date>;
let clock: number;
const tick = () => new Date(clock += 1_000);

function view(row: MessageRow) {
  return { ...row, sender: row.senderId === null ? null : { fullName: users.get(row.senderId)!.fullName } };
}
type Where = { threadId?: number; id?: { lt: number }; createdAt?: { gt: Date }; OR?: Array<{ senderId: null | { not: number } }> };
function matches(row: MessageRow, where: Where) {
  if (where.threadId !== undefined && row.threadId !== where.threadId) return false;
  if (where.id && !(row.id < where.id.lt)) return false;
  if (where.createdAt && !(row.createdAt > where.createdAt.gt)) return false;
  return !where.OR || where.OR.some(rule => rule.senderId === null ? row.senderId === null
    : row.senderId !== null && row.senderId !== rule.senderId.not);
}

const db = {
  setting: { findUnique: vi.fn(async () => null) },
  user: {
    findMany: vi.fn(async ({ where }: { where: { id: { in: number[] }; isActive: boolean; role: { in: Role[] };
      OR: Array<{ role?: Role; teamGroupMembership?: { is: { isActive: boolean } } }> } }) =>
      [...users.values()].filter(u => where.id.in.includes(u.id) && u.isActive === where.isActive && where.role.in.includes(u.role) &&
        where.OR.some(rule => u.role === rule.role || (rule.teamGroupMembership?.is.isActive && groupMembers.has(u.id))))
        .map(({ id, fullName }) => ({ id, fullName }))),
    findUnique: vi.fn(({ where }: { where: { id: number } }) => users.get(where.id) ?? null),
    findFirst: vi.fn(({ where }: { where: { id: number; isActive: boolean; role: { in: Role[] } } }) => {
      const user = users.get(where.id);
      return user && user.isActive === where.isActive && where.role.in.includes(user.role)
        ? { id: user.id, role: user.role, fullName: user.fullName } : null;
    }),
  },
  building: { findMany: vi.fn(() => []) },
  teamGroupMember: { findFirst: vi.fn(async ({ where }: { where: { userId: number; isActive: boolean } }) => {
    const user = users.get(where.userId);
    return user?.role === 'MANAGER' && user.isActive && where.isActive && groupMembers.has(user.id) ? { userId: user.id, isActive: true } : null;
  }) },
  teamThread: {
    findFirst: vi.fn(({ where }: { where: { kind: string; userId?: number; user?: { role: Role; isActive: boolean } } }) =>
      threads.find(t => t.kind === where.kind && (where.userId === undefined || t.userId === where.userId) &&
        (!where.user || (users.get(t.userId!)?.role === where.user.role && users.get(t.userId!)?.isActive === where.user.isActive))) ?? null),
    findUnique: vi.fn(({ where }: { where: { id: number } }) => threads.find(t => t.id === where.id) ?? null),
    findUniqueOrThrow: vi.fn(({ where }: { where: { id: number } }) => threads.find(t => t.id === where.id)!),
    create: vi.fn(({ data }: { data: { kind: 'GROUP' | 'BOT_DM'; userId?: number } }) => {
      const row = { id: Math.max(...threads.map(t => t.id)) + 1, kind: data.kind, userId: data.userId ?? null };
      threads.push(row);
      return row;
    }),
  },
  teamReadMark: {
    findUnique: vi.fn(({ where }: { where: { threadId_userId: { threadId: number; userId: number } } }) => {
      const at = marks.get(`${where.threadId_userId.threadId}:${where.threadId_userId.userId}`);
      return at ? { lastReadAt: at } : null;
    }),
  },
  teamMessage: {
    // This fixture has no pending proposal rows; proposal expiry is exercised in team-proposals.http.spec.ts.
    updateMany: vi.fn(async () => ({ count: 0 })),
    findFirst: vi.fn(({ where }: { where: Where }) => messages.filter(m => matches(m, where)).at(-1) ?? null),
    findUnique: vi.fn(({ where }: { where: { id: number } }) => messages.find(m => m.id === where.id) ?? null),
    count: vi.fn(({ where }: { where: Where }) => messages.filter(m => matches(m, where)).length),
    findMany: vi.fn(({ where, take }: { where: Where; take: number }) =>
      messages.filter(m => matches(m, where)).reverse().slice(0, take).map(view)),
    create: vi.fn(async ({ data }: { data: { threadId: number; kind: 'TEXT'; senderId: number; body: string | null; imageAssetId?: string; payload?: unknown } }) => {
      if (data.imageAssetId && messages.some(m => m.imageAssetId === data.imageAssetId)) {
        throw Object.assign(new Error('unique'), { code: 'P2002', meta: { target: 'team_messages_image_asset_id_key' } });
      }
      const row: MessageRow = {
        id: messages.length + 1, threadId: data.threadId, kind: data.kind, senderId: data.senderId, body: data.body,
        imageAssetId: data.imageAssetId ?? null, imageDeletedAt: null, payload: data.payload ?? null, proposalState: null, createdAt: tick(),
      };
      messages.push(row);
      return view(row);
    }),
  },
  // markRead's upsert: same forward-only rule as the SQL (ON CONFLICT ... WHERE last_read_at < EXCLUDED.last_read_at).
  $executeRaw: vi.fn((_sql: TemplateStringsArray, threadId: number, userId: number) => {
    const key = `${threadId}:${userId}`;
    const now = tick();
    const old = marks.get(key);
    if (old && !(old < now)) return 0;
    marks.set(key, now);
    return 1;
  }),
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
};

function cloudinary(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

describe('TEAM routes over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  const published: TeamChatEvent[] = [];
  const logged: string[] = [];

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-team-chat-http-secret-0123456789');
    vi.stubEnv('CLOUDINARY_URL', 'cloudinary://test-key:test-secret@rooms-demo');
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
      .overrideProvider(ANTHROPIC_CLIENT).useValue(null)
      .overrideProvider(TeamChatGateway).useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = moduleRef.get(TokenService);
    moduleRef.get(TeamChatEvents).changes.subscribe(event => published.push(event));
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => { logged.push(JSON.stringify(args)); });
      vi.spyOn(Logger, level).mockImplementation((...args: unknown[]) => { logged.push(JSON.stringify(args)); });
    }
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    clock = Date.UTC(2026, 11, 8, 1, 0, 0);
    published.length = 0;
    logged.length = 0;
    users = new Map(([
      [BOSS, 'BOSS', 'Boss'], [MANAGER, 'MANAGER', 'Quản lý Cầu Giấy'], [OTHER_MANAGER, 'MANAGER', 'Quản lý Đống Đa'],
      [TENANT, 'TENANT', 'Khách thuê'], [GUEST, 'GUEST', 'Khách'], [LOCKED_MANAGER, 'MANAGER', 'Đã khóa'],
    ] as const).map(([id, role, fullName]) => [id, {
      id, role, fullName, isActive: id !== LOCKED_MANAGER, mustChangePassword: false, passwordHash: `hash-${id}`,
    }]));
    threads = [{ id: GROUP, kind: 'GROUP', userId: null }, { id: OTHER_BOT_DM, kind: 'BOT_DM', userId: OTHER_MANAGER }];
    groupMembers = new Set([MANAGER, OTHER_MANAGER]);
    messages = [];
    marks = new Map();
    vi.stubGlobal('fetch', vi.fn());
  });

  const call = async (id: number | null, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = {};
    if (id !== null) {
      const user = users.get(id)!;
      headers.Authorization = `Bearer ${await tokens.signAccessToken({ ...user, isActive: true })}`;
    }
    const response = await inProcessHttp(app, method, ROOT + path, body, headers);
    return { ...response, body: response.body as { data?: any; error?: { code: string; fields?: Record<string, string> } } };
  };
  const send = (id: number, body: unknown) => call(id, 'POST', '/messages', body);
  const seed = (count: number, threadId = GROUP, senderId: number | null = BOSS) => {
    for (let i = 0; i < count; i++) {
      messages.push({
        id: messages.length + 1, threadId, kind: senderId === null ? 'BOT' : 'TEXT', senderId, body: `Tin ${messages.length + 1}`,
        imageAssetId: null, imageDeletedAt: null, payload: null, proposalState: null, createdAt: tick(),
      });
    }
  };

  it('TEAM-21: Boss and managers tag one another by ID; history and live events retain the exact selected names', async () => {
    users.get(MANAGER)!.fullName = 'An';
    users.get(OTHER_MANAGER)!.fullName = 'An';
    const body = '🌿 @An, @An!';
    const mentions = [{ userId: OTHER_MANAGER, start: 3 }, { userId: MANAGER, start: 8 }];
    const payload = { type: 'mentions', mentions: [{ userId: OTHER_MANAGER, start: 3, end: 6 }, { userId: MANAGER, start: 8, end: 11 }] };
    const sent = await send(BOSS, { body: '  ' + body + '  ', mentions: mentions.toReversed() });
    expect(sent.status).toBe(201);
    expect(sent.body.data.message).toMatchObject({ body, payload });
    expect(published.at(-1)).toMatchObject({ type: 'message', message: { body, payload } });
    expect((await send(MANAGER, { body: '@Boss', mentions: [{ userId: BOSS, start: 0 }] })).status).toBe(201);
    expect((await send(MANAGER, { body: '@An', mentions: [{ userId: OTHER_MANAGER, start: 0 }] })).status).toBe(201);
    users.get(OTHER_MANAGER)!.fullName = 'Tên mới'; groupMembers.delete(OTHER_MANAGER);
    const history = await call(MANAGER, 'GET', '/threads/' + GROUP + '/messages');
    expect(history.body.data.messages).toContainEqual(expect.objectContaining({ body, payload }));
  });

  it('TEAM-21: rejects out-of-group accounts, false labels, overlapping or invalid spans, and DM metadata', async () => {
    groupMembers.delete(OTHER_MANAGER);
    for (const id of [OTHER_MANAGER, TENANT, GUEST, LOCKED_MANAGER, 999]) {
      const result = await send(BOSS, { body: '@' + (users.get(id)?.fullName ?? 'Người cũ'), mentions: [{ userId: id, start: 0 }] });
      expect(result.status).toBe(400); expect(result.body.error?.code).toBe('VALIDATION_FAILED');
    }
    const tag = { userId: BOSS, start: 0 };
    for (const [body, mentions] of [['@Sai', [tag]], ['@Boss2', [tag]], ['x@Boss', [{ ...tag, start: 1 }]],
      ['@Boss', [tag, tag]], ['@Boss', [{ ...tag, start: -1 }]], ['@Boss', [null]], ['@Boss', [{ ...tag, fullName: 'Boss' }]]] as const) {
      expect((await send(MANAGER, { body, mentions })).status).toBe(400);
    }
    expect((await call(OTHER_MANAGER, 'POST', '/threads/' + OTHER_BOT_DM + '/messages',
      { body: '@Boss', mentions: [tag] })).status).toBe(400);
    expect(messages).toHaveLength(0); expect(published).toHaveLength(0);
  });

  it('TEAM-21: managers and the Boss can only tag other accounts', async () => {
    for (const sender of [BOSS, MANAGER]) {
      const result = await send(sender, { body: '@' + users.get(sender)!.fullName, mentions: [{ userId: sender, start: 0 }] });
      expect(result.status).toBe(400); expect(result.body.error?.code).toBe('VALIDATION_FAILED');
    }
    expect(messages).toHaveLength(0); expect(published).toHaveLength(0);
  });

  it('TEAM-08/21: mentioning a person named Bot Rooms does not dispatch the assistant; selecting @bot still does', async () => {
    users.get(MANAGER)!.fullName = 'Bot Rooms';
    const answer = vi.spyOn(app.get(TeamAssistantService), 'answerLater').mockImplementation(() => {});
    try {
      expect((await send(BOSS, { body: '@Bot Rooms ơi', mentions: [{ userId: MANAGER, start: 0 }] })).status).toBe(201);
      expect(answer).not.toHaveBeenCalled();
      expect((await send(BOSS, { body: '@bot hỏi @Bot Rooms', mentions: [{ userId: MANAGER, start: 9 }] })).status).toBe(201);
      expect(answer).toHaveBeenCalledOnce();
    } finally { answer.mockRestore(); }
  });

  it('TEAM-21/22: a person and the shared bot can have the same name, including in the same message', async () => {
    threads.push({ id: 115, kind: 'BOT_DM', userId: BOSS, botMemory: { '1': 'Tên của bot: Rio' } });
    users.get(MANAGER)!.fullName = 'Rio';
    const answer = vi.spyOn(app.get(TeamAssistantService), 'answerLater').mockImplementation(() => {});
    try {
      const human = await send(BOSS, { body: '@Rio ơi', mentions: [{ userId: MANAGER, start: 0 }] });
      expect(human.status).toBe(201); expect(answer).not.toHaveBeenCalled();
      const both = await send(BOSS, { body: '@Rio hỏi @Rio', mentions: [{ userId: MANAGER, start: 9 }] });
      expect(both.body.data.message.payload).toEqual({ type: 'mentions', botCommand: true, mentions: [{ userId: MANAGER, start: 9, end: 13 }] });
      expect(answer).toHaveBeenCalledOnce();
    } finally { answer.mockRestore(); }
  });

  it('TEAM-01: no token is 401; tenant, guest and a locked manager get NOT_FOUND on every route, never FORBIDDEN', async () => {
    seed(1);
    expect((await call(null, 'GET', '/threads')).status).toBe(401);
    for (const id of [TENANT, GUEST]) {
      for (const [method, path, body] of [
        ['GET', '/threads'], ['GET', `/threads/${GROUP}/messages`], ['POST', '/messages', { body: 'Xin chào' }],
        ['POST', `/threads/${GROUP}/read`], ['POST', '/photo-sign'], ['GET', '/messages/1/image'],
      ] as const) {
        const response = await call(id, method, path, body);
        expect(response.status, `${id} ${method} ${path}`).toBe(404);
        expect(response.body.error!.code).toBe('NOT_FOUND');
      }
    }
    // A locked account fails at the JWT guard (is_active = false), so it never reaches the team.
    expect((await call(LOCKED_MANAGER, 'GET', '/threads')).status).toBe(401);
    expect(messages).toHaveLength(1);
    expect(published).toEqual([]);
  });

  it('TEAM-01: a manager deactivated after the guard ran still gets NOT_FOUND inside the transaction', async () => {
    // The guard reads the user as active; the membership re-read inside the transaction does not.
    db.user.findFirst.mockImplementationOnce(() => null);
    const response = await send(MANAGER, { body: 'Xin chào' });
    expect(response.status).toBe(404);
    expect(messages).toHaveLength(0);
    expect(published).toEqual([]);
  });

  it('TEAM-03/06: a member posts to the GROUP; 1 and 2000 characters pass; there is no message limit', async () => {
    for (let i = 0; i < 80; i++) expect((await send(MANAGER, { body: 'x' })).status).toBe(201);
    const response = await send(BOSS, { body: `  ${'a'.repeat(2000)}  ` });
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.message).toMatchObject({
      threadId: GROUP, kind: 'TEXT', mine: true, senderId: BOSS, senderName: 'Boss', body: 'a'.repeat(2000), hasImage: false, imageExpired: false,
    });
    expect(messages).toHaveLength(81);
    expect(published.at(-1)).toMatchObject({ type: 'message', threadId: GROUP, senderId: BOSS });
  });

  it('TEAM-03: refuses empty, whitespace, 2001 characters, NUL, neither body nor image, and unknown fields', async () => {
    for (const body of [
      { body: '' }, { body: '   ' }, { body: 'a'.repeat(2001) }, { body: `a${String.fromCharCode(0)}b` }, {}, { body: 5 },
      { body: 'ok', threadId: OTHER_BOT_DM },
    ]) {
      const response = await send(MANAGER, body);
      expect(response.status, JSON.stringify(body).slice(0, 40)).toBe(400);
      expect(response.body.error!.code).toBe('VALIDATION_FAILED');
    }
    expect(messages).toHaveLength(0);
  });

  it('TEAM-03: history is newest first in pages of 50 with hasMore and beforeId', async () => {
    seed(60);
    const first = await call(MANAGER, 'GET', `/threads/${GROUP}/messages`);
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body.data.messages).toHaveLength(50);
    expect(first.body.data.messages[0]).toMatchObject({ id: 60, mine: false, senderId: BOSS, senderName: 'Boss' });
    expect(first.body.data.hasMore).toBe(true);
    const second = await call(MANAGER, 'GET', `/threads/${GROUP}/messages?beforeId=11`);
    expect(second.body.data.messages.map((m: { id: number }) => m.id)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(second.body.data.hasMore).toBe(false);
    expect((await call(MANAGER, 'GET', `/threads/${GROUP}/messages?beforeId=0`)).status).toBe(400);
    expect((await call(MANAGER, 'GET', '/threads/abc/messages')).status).toBe(400);
  });

  it('TEAM-14/15: Boss and managers each get their own bot thread, created on first use', async () => {
    const boss = await call(BOSS, 'GET', '/threads');
    expect(boss.status).toBe(200);
    expect(boss.headers['cache-control']).toBe('no-store');
    expect(boss.body.data.threads).toEqual([
      { id: GROUP, kind: 'GROUP', title: 'Nhóm Rooms', unread: 0, lastMessageAt: null },
      { id: expect.any(Number), kind: 'BOT_DM', title: 'Bot nhắc việc', unread: 0, lastMessageAt: null },
    ]);
    const manager = await call(MANAGER, 'GET', '/threads');
    expect(manager.body.data.threads.map((t: { kind: string; title: string }) => [t.kind, t.title]))
      .toEqual([['GROUP', 'Nhóm Rooms'], ['BOT_DM', 'Bot nhắc việc']]);
    expect(threads.filter(t => t.kind === 'BOT_DM' && t.userId === MANAGER)).toHaveLength(1);
    await call(MANAGER, 'GET', '/threads');
    expect(threads.filter(t => t.kind === 'BOT_DM' && t.userId === MANAGER)).toHaveLength(1);
    await call(BOSS, 'GET', '/threads');
    expect(threads.filter(t => t.kind === 'BOT_DM' && t.userId === BOSS)).toHaveLength(1);
    expect(threads.find(t => t.kind === 'BOT_DM' && t.userId === BOSS)!.id)
      .not.toBe(threads.find(t => t.kind === 'BOT_DM' && t.userId === MANAGER)!.id);
  });

  it('TEAM-15: another manager\'s bot thread is NOT_FOUND for history, read and its photos, even for the Boss', async () => {
    seed(1, OTHER_BOT_DM, null);
    messages[0]!.imageAssetId = ASSET;
    for (const id of [MANAGER, BOSS]) {
      for (const [method, path] of [
        ['GET', `/threads/${OTHER_BOT_DM}/messages`], ['POST', `/threads/${OTHER_BOT_DM}/read`], ['GET', '/messages/1/image'],
        ['GET', '/threads/999/messages'],
      ] as const) {
        const response = await call(id, method, path);
        expect(response.status, `${id} ${path}`).toBe(404);
        expect(response.body.error!.code).toBe('NOT_FOUND');
        expect(JSON.stringify(response.body)).not.toContain('Tin 1');
      }
    }
    expect(marks.size).toBe(0);
    expect((await call(OTHER_MANAGER, 'GET', `/threads/${OTHER_BOT_DM}/messages`)).body.data.messages).toHaveLength(1);
  });

  it('TEAM-05: unread counts others\' and bot messages after my mark, never mine; the mark only moves forward', async () => {
    seed(2, GROUP, BOSS);
    seed(1, GROUP, MANAGER);
    seed(1, GROUP, null);
    const unread = async () => (await call(MANAGER, 'GET', '/threads')).body.data.threads[0].unread as number;
    expect(await unread()).toBe(3);
    const read = await call(MANAGER, 'POST', `/threads/${GROUP}/read`);
    expect(read.status).toBe(200);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(published).toEqual([{ type: 'read', threadId: GROUP, userId: MANAGER }]);
    expect(await unread()).toBe(0);
    seed(1, GROUP, OTHER_MANAGER);
    expect(await unread()).toBe(1);
    // A mark already ahead (a newer tab) is not moved back and pushes nothing.
    const ahead = new Date(clock + 3_600_000);
    marks.set(`${GROUP}:${MANAGER}`, ahead);
    published.length = 0;
    expect((await call(MANAGER, 'POST', `/threads/${GROUP}/read`)).status).toBe(200);
    expect(marks.get(`${GROUP}:${MANAGER}`)).toBe(ahead);
    expect(published).toEqual([]);
  });

  it('TEAM-18: photo-sign gives a private upload into team/<group> bound to the caller', async () => {
    vi.mocked(fetch).mockResolvedValue(cloudinary({ settings: { folder_mode: 'fixed' } }));
    const response = await call(MANAGER, 'POST', '/photo-sign');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data).toMatchObject({
      folder: `team/${GROUP}`, type: 'authenticated', tags: `rooms-team-${GROUP}`,
      publicId: expect.stringMatching(new RegExp(`^photo-${MANAGER}-[a-f0-9-]{36}$`)),
    });
  });

  it('TEAM-18: a verified photo is sent once, its URL is signed for 5 minutes, and it is gone after the purge', async () => {
    const publicId = `team/${GROUP}/photo-${MANAGER}-${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`;
    const image = { assetId: ASSET, publicId, version: 3, format: 'jpg' };
    vi.mocked(fetch).mockResolvedValue(cloudinary({
      asset_id: ASSET, resource_type: 'image', type: 'authenticated', public_id: publicId, asset_folder: `team/${GROUP}`,
      version: 3, format: 'jpg', bytes: 1_000,
    }));
    const sent = await send(MANAGER, { image });
    expect(sent.status).toBe(201);
    expect(sent.body.data.message).toMatchObject({ body: null, hasImage: true, imageExpired: false });
    // The Boss cannot claim the manager's asset: the provider metadata names another publicId.
    const reused = await send(BOSS, { body: 'lại', image: { ...image, publicId: publicId.replace(`photo-${MANAGER}`, `photo-${BOSS}`) } });
    expect(reused.status).toBe(400);
    // The same upload sent twice hits the unique asset.
    const again = await send(MANAGER, { image });
    expect(again.status).toBe(400);
    expect(again.body.error!.fields).toEqual({ image: 'Ảnh này đã được dùng trong tin nhắn' });
    expect(messages).toHaveLength(1);

    const url = await call(OTHER_MANAGER, 'GET', `/messages/${messages[0]!.id}/image`);
    expect(url.status).toBe(200);
    expect(url.headers['cache-control']).toBe('no-store');
    const params = new URL(url.body.data.url as string).searchParams;
    expect(params.get('asset_id')).toBe(ASSET);
    expect(Number(params.get('expires_at')) - Number(params.get('timestamp'))).toBe(300);

    messages[0]!.imageDeletedAt = new Date();
    expect((await call(OTHER_MANAGER, 'GET', `/messages/${messages[0]!.id}/image`)).status).toBe(404);
    const history = await call(BOSS, 'GET', `/threads/${GROUP}/messages`);
    expect(history.body.data.messages[0]).toMatchObject({ hasImage: false, imageExpired: true });
    seed(1);
    expect((await call(BOSS, 'GET', `/messages/${messages[1]!.id}/image`)).status).toBe(404);
  });

  it('TEAM-17: message text never reaches the logs, even when the write fails', async () => {
    const secret = 'Khách 0912345678 hẹn xem phòng 203';
    expect((await send(MANAGER, { body: secret })).status).toBe(201);
    db.teamMessage.create.mockRejectedValueOnce(new Error('database down'));
    expect((await send(MANAGER, { body: secret })).status).toBe(500);
    expect(logged.join('\n')).not.toContain('0912345678');
  });
});
