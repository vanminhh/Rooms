import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Role } from '@prisma/client';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import type { ChatContract } from './manager-chat-building.js';

const ROOT = '/api/v1/me/chat/manager';
const OWN_CONVERSATION = 11;
const OTHER_CONVERSATION = 12;
const TENANT = 4;
const BUILDING_A = 21;
const BUILDING_B = 22;
const NOW = new Date('2026-12-02T12:00:00.000Z');
const users = new Map<number, Role>([
  [1, 'BOSS'], [2, 'MANAGER'], [3, 'GUEST'], [TENANT, 'TENANT'], [5, 'TENANT'], [6, 'TENANT'],
]);
const time = (id: number) => new Date(Date.UTC(2026, 11, 2, 12, id));
const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const lease = (id: number, buildingId: number, override: Partial<ChatContract> = {}): ChatContract => ({
  id, buildingId, status: 'ACTIVE', startDate: date('2026-09-01'), movedInAt: date('2026-09-01'),
  endedAt: null, room: { code: '203' }, ...override,
});
interface Conversation {
  id: number;
  buildingId: number;
  tenantId: number;
  createdAt: Date;
  lastExchangeAt: Date;
  tenantLastReadAt: Date | null;
}
type StoredMessage = {
  id: number;
  conversationId: number;
  kind: 'TEXT' | 'SYSTEM';
  senderId: number | null;
  sender: { fullName: string } | null;
  body: string;
  imageAssetId: string | null;
  createdAt: Date;
};
const initialMessages: StoredMessage[] = Array.from({ length: 60 }, (_, index) => {
  const id = index + 1;
  const own = id % 2 === 0;
  return {
    id,
    conversationId: OWN_CONVERSATION,
    kind: 'TEXT',
    senderId: own ? TENANT : 2,
    sender: { fullName: own ? 'Tenant' : 'Manager' },
    body: `Message ${id}`,
    imageAssetId: id === 59 ? 'private-image-asset-id' : null,
    createdAt: time(id),
  };
});

describe('CP-2 tenant manager chat over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let conversations: Conversation[];
  let messages: StoredMessage[];
  let contracts: ChatContract[];

  const findConversation = vi.fn((args: {
    where: { id: number; tenantId: number };
    select: { messages: { where: { id?: { lt: number } }; orderBy: { id: 'desc' }; take: number } };
  }) => {
    const { id, tenantId } = args.where;
    if (!conversations.some(row => row.id === id && row.tenantId === tenantId)) return null;
    const { where, orderBy, take } = args.select.messages;
    const rows = messages.filter(row => row.conversationId === id && (where.id === undefined || row.id < where.id.lt));
    return { messages: (orderBy.id === 'desc' ? rows.reverse() : rows).slice(0, take) };
  });
  const findMessage = vi.fn(({ where }: {
    where: { id: number; conversationId: number; conversation: { tenantId: number } };
  }) => {
    if (!conversations.some(row => row.id === where.conversationId && row.tenantId === where.conversation.tenantId)) return null;
    return messages.find(row => row.id === where.id && row.conversationId === where.conversationId) ?? null;
  });
  const updateMark = vi.fn(({ where, data }: {
    where: { id: number; tenantId: number; OR: [{ tenantLastReadAt: null }, { tenantLastReadAt: { lt: Date } }] };
    data: { tenantLastReadAt: Date };
  }) => {
    const row = conversations.find(item => item.id === where.id && item.tenantId === where.tenantId);
    if (!row || (row.tenantLastReadAt && row.tenantLastReadAt >= where.OR[1].tenantLastReadAt.lt)) return { count: 0 };
    row.tenantLastReadAt = data.tenantLastReadAt;
    return { count: 1 };
  });
  const findContracts = vi.fn(({ where }: { where: { tenantId: number } }) => where.tenantId === TENANT ? contracts : []);
  const createConversation = vi.fn(({ data }: { data: Omit<Conversation, 'id' | 'tenantLastReadAt'> }) => {
    const row = { id: 100 + conversations.length, tenantLastReadAt: null, ...data };
    if (conversations.some(item => item.tenantId === row.tenantId && item.buildingId === row.buildingId)) {
      throw new Error('Duplicate conversation');
    }
    conversations.push(row);
    return row;
  });
  const createMessage = vi.fn(({ data }: {
    data: Pick<StoredMessage, 'conversationId' | 'kind' | 'body' | 'createdAt'> & { senderId?: number };
  }) => {
    const row = {
      id: (messages.at(-1)?.id ?? 0) + 1,
      imageAssetId: null,
      senderId: data.senderId ?? null,
      sender: data.senderId ? { fullName: 'Tenant' } : null,
      ...data,
    };
    messages.push(row);
    return row;
  });
  const countMessages = vi.fn(({ where }: {
    where: {
      conversationId?: number; kind: 'TEXT'; senderId: number | { not: number }; createdAt?: { gt: Date };
    };
  }) => {
    const createdAfter = where.createdAt?.gt;
    const senderId = where.senderId;
    return messages.filter(row => (
      row.kind === where.kind
      && (where.conversationId === undefined || where.conversationId === row.conversationId)
      && (typeof senderId === 'number' ? row.senderId === senderId : row.senderId !== senderId.not)
      && (createdAfter === undefined || row.createdAt > createdAfter)
    )).length;
  });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'manager-chat-test-only-separate-from-runtime-key');
    const delegates = {
      contract: { findMany: findContracts },
      chatConversation: {
        findFirst: findConversation,
        findMany: ({ where }: { where: { tenantId: number } }) => conversations.filter(row => row.tenantId === where.tenantId)
          .sort((a, b) => b.id - a.id),
        create: createConversation,
        updateMany: updateMark,
        update: ({ where, data }: { where: { id: number }; data: { lastExchangeAt: Date } }) => {
          Object.assign(conversations.find(row => row.id === where.id)!, data);
        },
      },
      chatMessage: { findFirst: findMessage, create: createMessage, count: countMessages },
      building: {
        findMany: () => [],
        findUnique: ({ where }: { where: { id: number } }) => where.id === BUILDING_A
          ? { name: 'Cầu Giấy', manager: { fullName: 'Manager', isActive: true } }
          : { name: 'Đống Đa', manager: { fullName: 'Inactive manager', isActive: false } },
      },
    };
    const locks = new Map<number, Promise<void>>();
    type Tx = typeof delegates & { $queryRaw: (sql: TemplateStringsArray, key: number) => Promise<ChatContract[]> };
    const db = {
      ...delegates,
      async $transaction(callback: (tx: Tx) => Promise<unknown>) {
        let release: (() => void) | undefined;
        try {
          return await callback({
            ...delegates,
            async $queryRaw(sql, key) {
              const statement = sql.join('');
              if (statement.includes('FOR SHARE OF c')) {
                return structuredClone(findContracts({ where: { tenantId: key } }));
              }
              if (!statement.includes("pg_advisory_xact_lock(hashtext('rooms.manager-chat')")) {
                throw new Error('Unexpected SQL in chat fixture');
              }
              const previous = locks.get(key);
              const current = new Promise<void>(resolve => { release = resolve; });
              locks.set(key, current);
              await previous;
              return [];
            },
          });
        } finally {
          release?.();
        }
      },
      user: {
        findUnique: ({ where }: { where: { id: number } }) => ({
          id: where.id, role: users.get(where.id), isActive: true,
          mustChangePassword: where.id === 6, passwordHash: '',
        }),
      },
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(db).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = module.get(TokenService);
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    conversations = [
      { id: OWN_CONVERSATION, buildingId: BUILDING_A, tenantId: TENANT, createdAt: date('2026-09-13'),
        lastExchangeAt: date('2026-09-13'), tenantLastReadAt: null },
      { id: OTHER_CONVERSATION, buildingId: BUILDING_A, tenantId: 5, createdAt: date('2026-09-13'),
        lastExchangeAt: date('2026-09-13'), tenantLastReadAt: null },
    ];
    messages = [...initialMessages];
    contracts = [lease(1, BUILDING_A)];
  });
  afterEach(() => { vi.useRealTimers(); });

  async function call(method: string, path: string, id = TENANT, body?: unknown) {
    const authorization = id ? `Bearer ${await tokens.signAccessToken({ id, role: users.get(id)!, passwordHash: '' })}` : '';
    const result = await inProcessHttp(app, method, ROOT + path, body, { authorization, 'Accept-Language': 'en' });
    expect(result.headers['cache-control']).toBe('no-store');
    return result;
  }

  it('CHAT-50: the tenant routes require JWT, TENANT, and a current password', async () => {
    const cases = [
      [0, 401, 'UNAUTHENTICATED'], [1, 403, 'FORBIDDEN'], [2, 403, 'FORBIDDEN'],
      [3, 403, 'FORBIDDEN'], [6, 403, 'PASSWORD_CHANGE_REQUIRED'],
    ] as const;
    for (const [id, status, code] of cases) {
      const result = await call('GET', '/11/messages', id);
      expect(result.status).toBe(status);
      expect(result.body).toMatchObject({ error: { code } });
    }
    expect(findConversation).not.toHaveBeenCalled();
  });

  it('CHAT-52/55: pages the 60 messages newest first and keeps the asset ID private', async () => {
    const first = await call('GET', '/11/messages?limit=50');
    expect(first.status).toBe(200);
    const page = first.body as { data: { messages: { id: number }[]; hasMore: boolean } };
    expect(page.data.hasMore).toBe(true);
    expect(page.data.messages.map(({ id }) => id)).toEqual(Array.from({ length: 50 }, (_, i) => 60 - i));
    expect(page.data.messages[1]).toEqual({
      id: 59, kind: 'TEXT', mine: false, senderName: 'Manager', body: 'Message 59',
      hasImage: true, createdAt: '2026-12-02T12:59:00.000Z',
    });
    const second = await call('GET', '/11/messages?beforeId=11&limit=50');
    expect(second.status).toBe(200);
    const previous = second.body as typeof page;
    expect(previous.data.hasMore).toBe(false);
    expect(previous.data.messages.map(({ id }) => id)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it('CHAT-52/53: missing and foreign conversations look identical, including when marking read', async () => {
    for (const id of [12, 999]) {
      for (const [method, path, body] of [
        ['GET', `/${id}/messages`, undefined], ['POST', `/${id}/read`, { upToId: 60 }],
      ] as const) {
        const result = await call(method, path, TENANT, body);
        expect(result.status).toBe(404);
        expect(result.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
      }
    }
    expect(updateMark).not.toHaveBeenCalled();
  });

  it('CHAT-52: rejects a page larger than 50 and invalid identifiers with localized fields', async () => {
    const limit = await call('GET', '/11/messages?limit=51');
    expect(limit.status).toBe(400);
    expect(limit.body).toMatchObject({
      error: { code: 'VALIDATION_FAILED', fields: { limit: 'The page size must be between 1 and 50' } },
    });
    for (const [path, field] of [['/11/messages?beforeId=0', 'beforeId'], ['/2147483648/messages', 'id']]) {
      const result = await call('GET', path);
      expect(result.status).toBe(400);
      expect(result.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: { [field]: 'Invalid ID' } } });
    }
    expect(findConversation).not.toHaveBeenCalled();
  });

  it('CHAT-51/54: read uses the chosen message time and a stale tab cannot move it backwards', async () => {
    const newer = await call('POST', '/11/read', TENANT, { upToId: 59 });
    expect(newer.status).toBe(200);
    expect(newer.body).toEqual({ data: { ok: true } });
    expect(conversations[0].tenantLastReadAt).toEqual(new Date('2026-12-02T12:59:00.000Z'));
    const older = await call('POST', '/11/read', TENANT, { upToId: 58 });
    expect(older.status).toBe(200);
    expect(conversations[0].tenantLastReadAt).toEqual(new Date('2026-12-02T12:59:00.000Z'));
  });

  it('CHAT-50: the same active tenant opens one chat, and the server decides the building', async () => {
    conversations = [];
    const state = await call('GET', '');
    expect(state.body).toEqual({
      data: { conversation: null, manager: { name: 'Manager', isBoss: false }, canChat: true, purgeAt: null },
    });
    const open = () => call('POST', '', TENANT, { source: 'DIRECT' });
    const [first, second] = await Promise.all([open(), open()]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body).toEqual(second.body);
    expect(first.body).toMatchObject({ data: { conversation: { id: 100, buildingId: BUILDING_A, roomCode: '203' } } });
    expect(createConversation).toHaveBeenCalledOnce();
    const extra = await call('POST', '', TENANT, { source: 'DIRECT', buildingId: BUILDING_B });
    expect(extra.status).toBe(400);
  });

  it('CHAT-50: a first-time tenant with several holds opens chat at the earliest scheduled move-in', async () => {
    conversations = [];
    contracts = [
      lease(1, BUILDING_A, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-09') }),
      lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }),
    ];
    const response = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(response.body).toMatchObject({ data: { conversation: { buildingId: BUILDING_B } } });
    expect((await call('GET', '')).body).toMatchObject({
      data: { manager: { name: 'Quản lý tòa nhà', isBoss: true }, canChat: true },
    });
  });

  it('CHAT-50: opening uses the contract rows returned by the locking query', async () => {
    conversations = [];
    contracts = [lease(1, BUILDING_A, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-09') })];
    findContracts.mockImplementationOnce(() => {
      const locked = [...contracts];
      contracts.push(lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }));
      return locked;
    });
    const open = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(open.status).toBe(200);
    expect(open.body).toMatchObject({ data: { conversation: { buildingId: BUILDING_A } } });
    expect(findContracts).toHaveBeenCalledOnce();
  });

  it('CHAT-50/53/56: A stays current during B HOLD or ACTIVE and becomes inaccessible only after transfer', async () => {
    const b = lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-11-29') });
    contracts.push(b);
    expect((await call('GET', '')).body).toMatchObject({
      data: { canChat: true, conversation: { id: OWN_CONVERSATION, buildingId: BUILDING_A } },
    });
    b.status = 'ACTIVE';
    b.movedInAt = date('2026-11-29');
    expect((await call('GET', '')).body).toMatchObject({
      data: { canChat: true, conversation: { id: OWN_CONVERSATION, buildingId: BUILDING_A } },
    });
    contracts[0].status = 'ENDED';
    contracts[0].endedAt = date('2026-12-01');
    const closed = [
      await call('GET', '/11/messages'),
      await call('POST', '/11/messages', TENANT, { body: 'From an old tab' }),
      await call('POST', '/11/read', TENANT, { upToId: 60 }),
    ];
    for (const response of closed) {
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
    const state = await call('GET', '');
    expect(state.body).toMatchObject({ data: { conversation: null, canChat: true } });
    const open = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(open.body).toMatchObject({ data: { conversation: { id: 102, buildingId: BUILDING_B } } });
  });

  it('CHAT-50: an ended A stays readable when B is on hold, and sending is a conflict', async () => {
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }),
    ];
    const state = await call('GET', '');
    expect(state.body).toMatchObject({ data: { canChat: false, conversation: { id: OWN_CONVERSATION } } });
    expect((await call('GET', '/11/messages')).status).toBe(200);
    const send = await call('POST', '/11/messages', TENANT, { body: 'Hello' });
    expect(send.status).toBe(409);
    expect(send.body).toMatchObject({ error: { code: 'CONFLICT_STATE' } });
    const open = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(open.status).toBe(403);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('CHAT-50: a prior renter cannot transfer to a HOLD building even without an old conversation', async () => {
    conversations = [];
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }),
    ];
    expect((await call('GET', '')).body).toMatchObject({ data: { canChat: false, conversation: null } });
    expect((await call('POST', '', TENANT, { source: 'DIRECT' })).status).toBe(403);
    expect(createConversation).not.toHaveBeenCalled();
  });

  it('CHAT-50: a same-building renewal keeps chat A while the other building is active', async () => {
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { movedInAt: date('2026-11-29') }),
      lease(3, BUILDING_A, { movedInAt: date('2026-12-01') }),
    ];
    expect((await call('GET', '')).body).toMatchObject({
      data: { canChat: true, conversation: { id: OWN_CONVERSATION, buildingId: BUILDING_A } },
    });
  });

  it('CHAT-52: requires trimmed text of 1–2000 characters and rejects NUL and clientMsgId', async () => {
    for (const body of [{}, { body: null }, { body: 9 }, { body: '' }, { body: ' \t' },
      { body: 'x'.repeat(2001) }, { body: 'a\0b' }]) {
      const response = await call('POST', '/11/messages', TENANT, body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: {
        body: 'The message must contain 1 to 2000 characters and no NUL character',
      } } });
    }
    expect((await call('POST', '/11/messages', TENANT, { body: 'Hi', clientMsgId: 'abc' })).status).toBe(400);
    expect(createMessage).not.toHaveBeenCalled();
    const response = await call('POST', '/11/messages', TENANT, { body: ` ${'x'.repeat(2000)} \t` });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ data: { message: { body: 'x'.repeat(2000), kind: 'TEXT', mine: true } } });
  });

  it('CHAT-56/58/60: every handoff adds the fixed SYSTEM message, and only human messages reset retention', async () => {
    const initial = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(initial.body).toMatchObject({ data: { conversation: {
      lastExchangeAt: '2026-09-13T00:00:00.000Z', purgeAt: '2026-12-12T00:00:00.000Z',
    } } });
    for (let i = 0; i < 2; i++) {
      const handoff = await call('POST', '', TENANT, { source: 'BOT_HANDOFF' });
      expect(handoff.body).toEqual(initial.body);
    }
    expect(messages.slice(-2).map(row => ({ kind: row.kind, body: row.body, senderId: row.senderId })))
      .toEqual(Array.from({ length: 2 }, () => ({ kind: 'SYSTEM', body: 'Đã chuyển từ trợ lý ảo', senderId: null })));
    const sent = await call('POST', '/11/messages', TENANT, { body: '  Xin chào  ' });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ data: { message: { body: 'Xin chào' } } });
    const state = await call('GET', '');
    expect(state.body).toMatchObject({
      data: { purgeAt: '2027-03-02T12:00:00.000Z', conversation: { lastExchangeAt: '2026-12-02T12:00:00.000Z' } },
    });
  });

  it('CHAT-56: a thread past retention cannot be read, revived or handed off before the purge runs', async () => {
    conversations[0].lastExchangeAt = date('2026-09-01');
    const state = await call('GET', '');
    expect(state.body).toMatchObject({ data: { conversation: null, purgeAt: null } });
    expect((await call('GET', '/11/messages')).status).toBe(404);
    expect((await call('POST', '/11/messages', TENANT, { body: 'Stale tab' })).status).toBe(404);
    expect((await call('POST', '', TENANT, { source: 'BOT_HANDOFF' })).status).toBe(409);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('CHAT-59: at 59 sends by the account, only one of two parallel requests can commit', async () => {
    messages = Array.from({ length: 59 }, (_, i) => ({
      ...initialMessages[i], senderId: TENANT, createdAt: new Date('2026-12-02T11:30:00.000Z'),
      conversationId: i < 30 ? OWN_CONVERSATION : OTHER_CONVERSATION,
    }));
    const send = () => call('POST', '/11/messages', TENANT, { body: 'One slot left' });
    const outcomes = await Promise.all([send(), send()]);
    expect(outcomes.map(item => item.status).sort((a, b) => a - b)).toEqual([201, 429]);
    expect(outcomes.find(item => item.status === 429)?.body).toMatchObject({ error: { code: 'TOO_MANY_REQUESTS' } });
    expect((await send()).status).toBe(429);
    expect(createMessage).toHaveBeenCalledOnce();
    vi.setSystemTime(new Date('2026-12-02T12:30:00.000Z'));
    expect((await send()).status).toBe(201);
  });
});
