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
interface ThreadRow {
  id: number; kind: 'GROUP' | 'BOT_DM' | 'STAFF_DM'; userId: number | null; botMemory?: Record<string, string>;
  participantLowId?: number; participantHighId?: number;
}
interface MessageRow {
  id: number; threadId: number; kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL'; senderId: number | null; body: string | null;
  imageAssetId: string | null; imageDeletedAt: Date | null; payload: unknown; proposalState: null; createdAt: Date;
}

let users: Map<number, UserRow>;
let groupMembers: Set<number>;
let threads: ThreadRow[];
let messages: MessageRow[];
let marks: Map<string, Date>;
let directMarks: Map<string, number | null>;
interface PhotoRow { messageId: number; position: number; assetId: string; deletedAt?: Date | null }
let photos: PhotoRow[];
let clock: number;
let transactionOpen: boolean;
const tick = () => new Date(clock += 1_000);

function view(row: MessageRow, withPhotos = false) {
  return {
    ...row, sender: row.senderId === null ? null : { fullName: users.get(row.senderId)!.fullName },
    ...(withPhotos && { photos: photos.filter(photo => photo.messageId === row.id)
      .map(photo => ({ position: photo.position, deletedAt: photo.deletedAt ?? null })) }),
  };
}
type Where = { threadId?: number; id?: { lt: number }; createdAt?: { gt: Date }; OR?: Array<{ senderId: null | { not: number } }> };
function matches(row: MessageRow, where: Where) {
  if (where.threadId !== undefined && row.threadId !== where.threadId) return false;
  if (where.id && !(row.id < where.id.lt)) return false;
  if (where.createdAt && !(row.createdAt > where.createdAt.gt)) return false;
  return !where.OR || where.OR.some(rule => rule.senderId === null ? row.senderId === null
    : row.senderId !== null && row.senderId !== rule.senderId.not);
}

function reservePhoto(photo: PhotoRow) {
  if (photos.some(saved => saved.assetId === photo.assetId)) {
    throw Object.assign(new Error('asset already belongs to a message'), { code: 'P2002', meta: { target: ['asset_id'] } });
  }
  photos.push(photo);
}

function directSummaries(userId: number, onlyThreadId?: number) {
  return threads.filter(t => t.kind === 'STAFF_DM' && (t.participantLowId === userId || t.participantHighId === userId)
    && (onlyThreadId === undefined || t.id === onlyThreadId)).flatMap(t => {
    const key = `${t.id}:${userId}`;
    const inbox = messages.filter(m => m.threadId === t.id);
    const last = inbox.at(-1);
    if (!last && !directMarks.has(key)) return [];
    const peer = users.get((t.participantLowId === userId ? t.participantHighId : t.participantLowId)!)!;
    return [{
      id: t.id, peerId: peer.id, fullName: peer.fullName, buildingNames: peer.role === 'MANAGER' ? ['Hà Đông'] : [], canSend: peer.isActive && ['BOSS', 'MANAGER'].includes(peer.role),
      unread: inbox.filter(m => m.senderId === peer.id && m.id > (directMarks.get(key) ?? 0)).length,
      lastMessageId: last?.id ?? null, lastMessageAt: last?.createdAt ?? null,
    }];
  });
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
    findUnique: vi.fn(({ where }: { where: { id?: number; threadId_id?: { threadId: number; id: number } } }) => {
      const row = messages.find(m => where.threadId_id
        ? m.id === where.threadId_id.id && m.threadId === where.threadId_id.threadId : m.id === where.id);
      return row ? view(row) : null;
    }),
    findUniqueOrThrow: vi.fn(({ where }: { where: { id: number } }) => view(messages.find(m => m.id === where.id)!, true)),
    count: vi.fn(({ where }: { where: Where }) => messages.filter(m => matches(m, where)).length),
    findMany: vi.fn(({ where, take, select }: { where: Where; take: number; select: { photos?: unknown } }) =>
      messages.filter(m => matches(m, where)).reverse().slice(0, take).map(m => view(m, !!select.photos))),
    create: vi.fn(async ({ data }: { data: { threadId: number; kind: 'TEXT'; senderId: number; body: string | null; imageAssetId?: string; payload?: unknown } }) => {
      if (data.imageAssetId && messages.some(m => m.imageAssetId === data.imageAssetId)) {
        throw Object.assign(new Error('unique'), { code: 'P2002', meta: { target: 'team_messages_image_asset_id_key' } });
      }
      const row: MessageRow = {
        id: messages.length + 1, threadId: data.threadId, kind: data.kind, senderId: data.senderId, body: data.body,
        imageAssetId: data.imageAssetId ?? null, imageDeletedAt: null, payload: data.payload ?? null, proposalState: null, createdAt: tick(),
      };
      // The SQL trigger mirrors an ordinary write to photo position 1.
      if (row.imageAssetId) reservePhoto({ messageId: row.id, position: 1, assetId: row.imageAssetId });
      messages.push(row);
      return view(row);
    }),
  },
  teamMessagePhoto: {
    createMany: vi.fn(async ({ data }: { data: PhotoRow[] }) => {
      for (const photo of data) reservePhoto(photo);
      return { count: data.length };
    }),
    findUnique: vi.fn(async ({ where }: { where: { messageId_position: { messageId: number; position: number } } }) => {
      const { messageId, position } = where.messageId_position;
      return photos.find(photo => photo.messageId === messageId && photo.position === position) ?? null;
    }),
  },
  $queryRaw: vi.fn(async (sql: TemplateStringsArray, ...values: unknown[]) => {
    const statement = sql.join('?');
    if (statement.includes('SELECT id FROM users') || statement.includes('SELECT id FROM team_threads')) return [];
    if (statement.includes('INSERT INTO team_threads')) {
      const [low, high] = values as [number, number];
      const existing = threads.find(t => t.participantLowId === low && t.participantHighId === high);
      if (existing) return [{ id: existing.id }];
      const id = Math.max(...threads.map(t => t.id)) + 1;
      threads.push({ id, kind: 'STAFF_DM', userId: null, participantLowId: low, participantHighId: high });
      return [{ id }];
    }
    if (statement.includes('LEFT JOIN LATERAL')) {
      return directSummaries(Number(values[0]), (values[4] as { values?: number[] })?.values?.[0]);
    }
    throw new Error('Unexpected SQL in the team chat fixture');
  }),
  // markRead's upsert: same forward-only rule as the SQL (ON CONFLICT ... WHERE last_read_at < EXCLUDED.last_read_at).
  $executeRaw: vi.fn((sql: TemplateStringsArray, threadId: number, userId: number, through?: number) => {
    const key = `${threadId}:${userId}`;
    if (sql.join('?').includes('DO NOTHING')) {
      if (directMarks.has(key)) return 0;
      directMarks.set(key, null);
      return 1;
    }
    if (through !== undefined) {
      if ((directMarks.get(key) ?? 0) >= through) return 0;
      directMarks.set(key, through);
      return 1;
    }
    const now = tick();
    const old = marks.get(key);
    if (old && !(old < now)) return 0;
    marks.set(key, now);
    return 1;
  }),
  $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => {
    const before = { threads: threads.slice(), messages: messages.slice(), photos: photos.slice(), directMarks: new Map(directMarks) };
    transactionOpen = true;
    try {
      return await fn(db);
    } catch (error) {
      ({ threads, messages, photos, directMarks } = before);
      throw error;
    } finally {
      transactionOpen = false;
    }
  }),
};

function cloudinary(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

describe('TEAM routes over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  const published: TeamChatEvent[] = [];
  const eventTx: boolean[] = [];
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
    moduleRef.get(TeamChatEvents).changes.subscribe(event => {
      published.push(event);
      eventTx.push(transactionOpen);
    });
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
    eventTx.length = 0;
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
    directMarks = new Map();
    photos = [];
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
  const openDirect = (actor: number, peer: number) => call(actor, 'POST', `/threads/direct/${peer}`);
  const listDirect = async (actor: number) => {
    const list = await call(actor, 'GET', '/threads?includeDirect=true');
    expect(list.status).toBe(200);
    expect(list.body.data.directMessaging).toBe(true);
    return (list.body.data.threads as { id: number; kind: string; unread: number }[]).filter(t => t.kind === 'STAFF_DM');
  };
  const photoFor = (threadId: number, senderId: number, n: number) => ({
    assetId: `dm-asset-${n}`, publicId: `team/${threadId}/photo-${senderId}-00000000-0000-0000-0000-${String(n).padStart(12, '0')}`, version: 3, format: 'jpg',
  });
  const verifyPhotos = (images: ReturnType<typeof photoFor>[], oversize?: string) => vi.mocked(fetch).mockImplementation(async url => {
    const path = new URL(url instanceof Request ? url.url : url).pathname;
    const image = images.find(item => path.endsWith('/' + item.assetId));
    if (!image) return cloudinary({}, 404);
    return cloudinary({
      asset_id: image.assetId, public_id: image.publicId, version: image.version, format: image.format, type: 'authenticated',
      resource_type: 'image', bytes: image.assetId === oversize ? 5 * 1024 * 1024 + 1 : 2_000,
    });
  });
  const seed = (count: number, threadId = GROUP, senderId: number | null = BOSS) => {
    for (let i = 0; i < count; i++) {
      messages.push({
        id: messages.length + 1, threadId, kind: senderId === null ? 'BOT' : 'TEXT', senderId, body: `Tin ${messages.length + 1}`,
        imageAssetId: null, imageDeletedAt: null, payload: null, proposalState: null, createdAt: tick(),
      });
    }
  };

  it('TEAM-03/21: a reply keeps its verified source alongside mentions in history and live events', async () => {
    seed(1);
    const quote = { messageId: 1, author: 'Boss', excerpt: 'Tin 1' };
    const result = await send(MANAGER, { body: 'OK @Boss', mentions: [{ userId: BOSS, start: 3 }], replyToMessageId: 1 });
    expect(result.status).toBe(201);
    const payload = { quote, type: 'mentions', mentions: [{ userId: BOSS, start: 3, end: 8 }] };
    expect(result.body.data.message.payload).toEqual(payload);
    expect(published.at(-1)).toMatchObject({ message: { payload } });
    const history = await call(BOSS, 'GET', '/threads/' + GROUP + '/messages');
    expect(history.body.data.messages[0].payload).toEqual(payload);
    expect(history.body.data.messages[1].payload).toBeNull();
  });

  it('TEAM-03/19/23: a reply cannot reference a message outside its authorized thread', async () => {
    const direct = (await openDirect(BOSS, MANAGER)).body.data.thread.id;
    seed(1, direct);
    const body = { body: 'OK', replyToMessageId: 1 };
    expect((await send(BOSS, body)).status).toBe(404);
    expect((await send(BOSS, { ...body, replyToMessageId: 999 })).status).toBe(404);
    for (const invalid of [0, -1, 1.5, null, '1']) {
      expect((await send(BOSS, { ...body, replyToMessageId: invalid })).status).toBe(400);
    }
    const path = '/threads/' + direct + '/messages';
    expect((await call(OTHER_MANAGER, 'POST', path, body)).status).toBe(404);
    groupMembers.delete(MANAGER);
    expect((await send(MANAGER, body)).status).toBe(404);
    expect(messages).toHaveLength(1);
    const reply = await call(MANAGER, 'POST', path, body);
    expect(reply.body.data.message.payload.quote).toEqual({ messageId: 1, author: 'Boss', excerpt: 'Tin 1' });
  });

  it('TEAM-03: replying to an image-only message retains its source without copying the photo', async () => {
    seed(1);
    messages[0].body = null;
    messages[0].imageAssetId = ASSET;
    const result = await send(MANAGER, { body: 'OK', replyToMessageId: 1 });
    expect(result.body.data.message.payload.quote).toEqual({ messageId: 1, author: 'Boss', excerpt: 'Ảnh' });
  });

  it('TEAM-08: replying to a bot message does not invoke the bot', async () => {
    seed(1, GROUP, null);
    messages[0].body = 'Gọi @bot trong nhóm';
    const answer = vi.spyOn(app.get(TeamAssistantService), 'answerLater');
    try {
      const result = await send(MANAGER, { body: 'OK', replyToMessageId: 1 });
      expect(result.body.data.message.payload.quote.excerpt).toBe('Gọi @bot trong nhóm');
      expect(answer).not.toHaveBeenCalled();
    } finally { answer.mockRestore(); }
  });

  it('TEAM-15: the Boss can reply to Rio in their private thread', async () => {
    const id = 115;
    threads.push({ id, kind: 'BOT_DM', userId: BOSS, botMemory: { '1': 'Tên của bot: Rio' } });
    seed(1, id, null);
    const answer = vi.spyOn(app.get(TeamAssistantService), 'answerDmLater').mockImplementation(() => {});
    try {
      const reply = await call(BOSS, 'POST', '/threads/' + id + '/messages', { body: 'OK', replyToMessageId: 1 });
      expect(reply.body.data.message.payload.quote).toEqual({ messageId: 1, author: 'Rio', excerpt: 'Tin 1' });
      expect(answer).toHaveBeenCalledWith(BOSS, reply.body.data.message.id);
    } finally { answer.mockRestore(); }
  });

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
      { body: '@Boss', mentions: [tag] })).status).toBe(403);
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
      const both = await send(BOSS, { body: '@Rio hỏi @Rio, @bot', mentions: [{ userId: MANAGER, start: 0 }] });
      expect(both.body.data.message.payload).toMatchObject({ type: 'mentions', botCommand: true, mentions: [{ userId: MANAGER, start: 0, end: 4 }] });
      expect(answer).toHaveBeenCalledOnce();
    } finally { answer.mockRestore(); }
  });

  it('TEAM-08/21: email and a selected human tag are ordinary text; repeated explicit bot tags dispatch once', async () => {
    users.get(MANAGER)!.fullName = 'bot';
    const answer = vi.spyOn(app.get(TeamAssistantService), 'answerLater').mockImplementation(() => {});
    try {
      const body = '🌿 mail@bot.vn @bot';
      const mentions = [{ userId: MANAGER, start: body.lastIndexOf('@') }];
      await send(BOSS, { body, mentions });
      expect(answer).not.toHaveBeenCalled();
      const addressed = body + ', (@BOT) @bot!';
      const result = await send(BOSS, { body: addressed, mentions });
      expect(result.body.data.message.body).toBe(addressed);
      expect(answer).toHaveBeenCalledExactlyOnceWith(BOSS, result.body.data.message.id);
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

  it.each([[BOSS, MANAGER], [MANAGER, OTHER_MANAGER]])('TEAM-23: %i and %i share one thread; an empty tab appears only for the opener', async (a, b) => {
    groupMembers.delete(MANAGER);
    const first = await openDirect(a, b);
    expect(first.status).toBe(200);
    const { id } = first.body.data.thread;
    expect(await listDirect(a)).toEqual([expect.objectContaining({
      id, title: users.get(b)!.fullName, peer: { userId: b, fullName: users.get(b)!.fullName, buildingNames: ['Hà Đông'] },
      canSend: true, unread: 0, lastMessageId: null,
    })]);
    expect(await listDirect(b)).toEqual([]);
    expect((await openDirect(b, a)).body.data.thread.id).toBe(id);
    expect(threads.filter(t => t.kind === 'STAFF_DM')).toHaveLength(1);
    expect(published).toEqual([]);
    const old = await call(a, 'GET', '/threads');
    expect(old.status).toBe(200);
    expect(old.body.data).not.toHaveProperty('directMessaging');
    expect(old.body.data.threads.every((r: ThreadRow) => r.kind !== 'STAFF_DM')).toBe(true);
  });

  it('TEAM-23: opening a self chat is invalid; an unavailable peer or nonstaff actor is not found', async () => {
    expect((await openDirect(MANAGER, MANAGER)).body.error?.code).toBe('VALIDATION_FAILED');
    for (const peer of [TENANT, GUEST, LOCKED_MANAGER, 999]) {
      const res = await openDirect(MANAGER, peer);
      expect([res.status, res.body.error?.code]).toEqual([404, 'NOT_FOUND']);
    }
    expect((await openDirect(TENANT, MANAGER)).status).toBe(404);
    expect((await openDirect(GUEST, MANAGER)).status).toBe(404);
    expect((await call(MANAGER, 'POST', '/threads/direct/2147483648')).status).toBe(400);
    expect(threads.every(t => t.kind !== 'STAFF_DM')).toBe(true);
  });

  it('TEAM-04/05/17/23: first message adds the peer tab, private text never calls the bot and read IDs only advance', async () => {
    const assistant = app.get(TeamAssistantService);
    const groupAnswer = vi.spyOn(assistant, 'answerLater');
    const dmAnswer = vi.spyOn(assistant, 'answerDmLater');
    try {
      const { id } = (await openDirect(MANAGER, OTHER_MANAGER)).body.data.thread;
      const secondThread = (await openDirect(OTHER_MANAGER, BOSS)).body.data.thread.id as number;
      const path = `/threads/${id}`;
      expect(await listDirect(OTHER_MANAGER)).toEqual([expect.objectContaining({ id: secondThread, unread: 0 })]);
      const first = await call(MANAGER, 'POST', path + '/messages', { body: '  @bot Nhắn riêng  ' });
      expect(first.status).toBe(201);
      const readId = first.body.data.message.id as number;
      expect(first.body.data.message).toMatchObject({ senderId: MANAGER, threadId: id, body: '@bot Nhắn riêng', payload: null, kind: 'TEXT', mine: true });
      const last = await call(MANAGER, 'POST', path + '/messages', { body: 'Lưu vào bộ nhớ: nội dung riêng' });
      expect(last.status).toBe(201);
      const lastId = last.body.data.message.id as number;
      const other = await call(BOSS, 'POST', `/threads/${secondThread}/messages`, { body: 'Còn một tin bên tab khác' });
      expect(other.status).toBe(201);
      expect(await listDirect(OTHER_MANAGER)).toEqual([
        expect.objectContaining({ id, unread: 2, lastMessageId: lastId }),
        expect.objectContaining({ id: secondThread, unread: 1 }),
      ]);
      expect((await listDirect(MANAGER))[0].unread).toBe(0);
      const history = await call(OTHER_MANAGER, 'GET', path + '/messages');
      expect(history.body.data.messages.map((row: MessageRow) => row.id)).toEqual([lastId, readId]);
      expect(history.body.data.messages[1]).toMatchObject({ mine: false, images: [] });
      expect((await call(OTHER_MANAGER, 'POST', path + '/read')).status).toBe(400);
      expect((await call(OTHER_MANAGER, 'POST', path + '/read', { throughMessageId: other.body.data.message.id })).status).toBe(404);
      expect((await call(OTHER_MANAGER, 'POST', path + '/read', { throughMessageId: readId })).status).toBe(200);
      expect((await listDirect(OTHER_MANAGER)).map(row => row.unread)).toEqual([1, 1]);
      expect((await call(OTHER_MANAGER, 'POST', path + '/read', { throughMessageId: lastId })).status).toBe(200);
      expect((await call(OTHER_MANAGER, 'POST', path + '/read', { throughMessageId: readId })).status).toBe(200);
      expect((await listDirect(OTHER_MANAGER)).map(row => row.unread)).toEqual([0, 1]);
      expect((await openDirect(OTHER_MANAGER, MANAGER)).body.data.thread.unread).toBe(0);
      expect(published.map(event => event.type)).toEqual(['message', 'message', 'message', 'read', 'read']);
      expect(eventTx).toEqual([false, false, false, false, false]);
      expect(groupAnswer).not.toHaveBeenCalled();
      expect(dmAnswer).not.toHaveBeenCalled();
      expect(logged.join('\n')).not.toMatch(/Nhắn riêng|nội dung riêng/);
    } finally { groupAnswer.mockRestore(); dmAnswer.mockRestore(); }
  });

  it('TEAM-01/18/23: only the pair can read, send, mark read or get photo URLs; the active peer keeps history when the other is locked', async () => {
    const { id } = (await openDirect(MANAGER, OTHER_MANAGER)).body.data.thread;
    const path = `/threads/${id}`;
    const image = photoFor(id, MANAGER, 1);
    verifyPhotos([image]);
    const message = (await call(MANAGER, 'POST', path + '/messages', { images: [image] })).body.data.message;
    expect(message).toMatchObject({ body: null, images: [{ position: 1, expired: false }] });
    for (const actor of [BOSS, TENANT]) {
      for (const [method, endpoint, body] of [
        ['GET', path + '/messages', undefined], ['POST', path + '/messages', { body: 'không được gửi' }],
        ['POST', path + '/read', { throughMessageId: message.id }], ['POST', path + '/photo-sign', undefined],
        ['GET', `/messages/${message.id}/image`, undefined], ['GET', `/messages/${message.id}/images/2`, undefined],
      ] as const) {
        const result = await call(actor, method, endpoint, body);
        expect([result.status, result.body.error?.code], endpoint).toEqual([404, 'NOT_FOUND']);
      }
    }
    expect(await listDirect(BOSS)).toEqual([]);
    users.get(OTHER_MANAGER)!.isActive = false;
    expect((await listDirect(MANAGER))[0]).toMatchObject({ canSend: false });
    expect((await call(MANAGER, 'GET', path + '/messages')).body.data.messages).toHaveLength(1);
    expect((await call(MANAGER, 'POST', path + '/messages', { body: 'Gửi lúc người kia khóa' })).body.error?.code).toBe('CONFLICT_STATE');
    expect((await call(MANAGER, 'POST', path + '/photo-sign')).status).toBe(409);
    expect((await call(OTHER_MANAGER, 'GET', path + '/messages')).status).toBe(401);
  });

  it.each([{}, { body: '' }, { body: '  ' }, { body: 'a\0b' }, { body: '🙂'.repeat(2001) },
    { body: 3 }, { body: 'chữ', images: null }, { images: [] }, { images: [null] },
    { body: 'chữ', unknown: 1 },
  ])('TEAM-03/23: rejects invalid direct text, image shape or extra JSON fields', async input => {
    const { id } = (await openDirect(BOSS, MANAGER)).body.data.thread;
    const result = await call(BOSS, 'POST', `/threads/${id}/messages`, input);
    expect([result.status, result.body.error?.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(messages).toEqual([]);
    expect(published).toEqual([]);
  });

  it('TEAM-15/18: managers cannot sign or send private photos to Rio', async () => {
    const path = '/threads/' + OTHER_BOT_DM;
    expect((await call(OTHER_MANAGER, 'POST', path + '/photo-sign')).status).toBe(403);
    const image = photoFor(OTHER_BOT_DM, OTHER_MANAGER, 1);
    expect((await call(OTHER_MANAGER, 'POST', path + '/messages', { image })).status).toBe(403);
    expect(messages).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('TEAM-03/18/23: five ordered photos are one message and signed individually for both participants', async () => {
    const { id } = (await openDirect(BOSS, MANAGER)).body.data.thread;
    const path = `/threads/${id}`;
    vi.mocked(fetch).mockResolvedValue(cloudinary({ settings: { folder_mode: 'fixed' } }));
    const signed = await call(BOSS, 'POST', path + '/photo-sign');
    expect(signed.status).toBe(200);
    expect(signed.body.data).toMatchObject({ folder: `team/${id}`, type: 'authenticated',
      publicId: expect.stringMatching(/^photo-1-[a-f0-9-]{36}$/) });
    const images = [1, 2, 3, 4, 5].map(n => photoFor(id, BOSS, n));
    verifyPhotos(images);
    const body = '🙂'.repeat(2000);
    const res = await call(BOSS, 'POST', path + '/messages', { body, images });
    expect(res.status).toBe(201);
    const messageId = res.body.data.message.id as number;
    expect(res.body.data.message).toMatchObject({ body, hasImage: true,
      images: [1, 2, 3, 4, 5].map(position => ({ position, expired: false })) });
    expect(messages).toHaveLength(1);
    expect(published).toHaveLength(1);
    expect(eventTx).toEqual([false]);
    expect(JSON.stringify(published)).not.toMatch(/dm-asset|cloudinary/);
    expect((await listDirect(MANAGER))[0]).toMatchObject({ id, unread: 1 });
    for (const [index, image] of images.entries()) {
      const url = await call(MANAGER, 'GET', `/messages/${messageId}/images/${index + 1}`);
      expect(url.status).toBe(200);
      expect(new URL(url.body.data.url as string).searchParams.get('asset_id')).toBe(image.assetId);
    }
    const primary = await call(BOSS, 'GET', `/messages/${messageId}/image`);
    expect(new URL(primary.body.data.url as string).searchParams.get('asset_id')).toBe(images[0].assetId);
    photos[2].deletedAt = new Date();
    expect((await call(MANAGER, 'GET', `/messages/${messageId}/images/3`)).status).toBe(404);
    expect((await call(MANAGER, 'GET', `/messages/${messageId}/images/6`)).status).toBe(400);
    const history = (await call(MANAGER, 'GET', path + '/messages')).body.data.messages;
    expect(history[0].images[2]).toEqual({ position: 3, expired: true });
    expect(JSON.stringify(history)).not.toMatch(/dm-asset|cloudinary/);
  });

  it('TEAM-18/23: rejects six, repeated, oversized, wrong-owner and wrong-thread images before any write', async () => {
    const { id } = (await openDirect(BOSS, MANAGER)).body.data.thread;
    const path = `/threads/${id}/messages`;
    const images = [1, 2, 3, 4, 5, 6].map(n => photoFor(id, BOSS, n));
    expect((await call(BOSS, 'POST', path, { images })).status).toBe(400);
    expect((await call(BOSS, 'POST', path, { images: [images[0], images[0]] })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
    verifyPhotos(images, images[1].assetId);
    expect((await call(BOSS, 'POST', path, { images: images.slice(0, 2) })).status).toBe(400);
    expect((await call(MANAGER, 'POST', path, { images: [images[0]] })).status).toBe(400);
    expect((await call(BOSS, 'POST', path, { images: [photoFor(GROUP, BOSS, 1)] })).status).toBe(400);
    expect(messages).toEqual([]);
    expect(photos).toEqual([]);
    expect(published).toEqual([]);
  });

  it('TEAM-18/23: a reused secondary photo rolls back a new message and its first photo', async () => {
    const { id } = (await openDirect(BOSS, MANAGER)).body.data.thread;
    const path = `/threads/${id}/messages`;
    const [one, two, three] = [1, 2, 3].map(n => photoFor(id, BOSS, n));
    verifyPhotos([one, two, three]);
    expect((await call(BOSS, 'POST', path, { images: [one, two] })).status).toBe(201);
    expect((await call(BOSS, 'POST', path, { images: [three, two] })).body.error?.code).toBe('VALIDATION_FAILED');
    expect(photos.map(photo => photo.assetId)).toEqual([one.assetId, two.assetId]);
    expect(messages).toHaveLength(1);
    expect(published).toHaveLength(1);
  });

  it('TEAM-01/18/23: rechecks writers after image verification', async () => {
    const { id } = (await openDirect(BOSS, MANAGER)).body.data.thread;
    const image = photoFor(id, BOSS, 1);
    vi.mocked(fetch).mockImplementationOnce(async () => {
      users.get(MANAGER)!.isActive = false;
      return cloudinary({ asset_id: image.assetId, public_id: image.publicId, version: image.version,
        format: image.format, resource_type: 'image', type: 'authenticated', bytes: 1000 });
    });
    expect((await call(BOSS, 'POST', `/threads/${id}/messages`, { images: [image] })).status).toBe(409);
    expect(messages).toEqual([]);
    expect(published).toEqual([]);
  });
});
