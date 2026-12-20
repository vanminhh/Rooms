import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Prisma, Role } from '@prisma/client';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import type { Mail } from '../mailer/mailer.service.js';
import { MailerService } from '../mailer/mailer.service.js';
import type { ChatContract } from './manager-chat-building.js';
import { ManagerChatEvents, type ManagerChatEvent } from './manager-chat.events.js';

const ROOT = '/api/v1/me/chat/manager';
const STAFF_ROOT = '/api/v1/staff/chat/conversations';
const OWN_CONVERSATION = 11;
const OTHER_CONVERSATION = 12;
const TENANT = 4;
const BUILDING_A = 21;
const BUILDING_B = 22;
const NOW = new Date('2026-12-02T12:00:00.000Z');
const users = new Map<number, Role>([
  [1, 'BOSS'], [2, 'MANAGER'], [3, 'GUEST'], [TENANT, 'TENANT'], [5, 'TENANT'], [6, 'TENANT'],
  [7, 'MANAGER'], [8, 'MANAGER'],
]);
const time = (id: number) => new Date(Date.UTC(2026, 11, 2, 12, id));
const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const lease = (id: number, buildingId: number, override: Partial<ChatContract> = {}) => ({
  id, buildingId, roomId: 2030 + id, status: 'ACTIVE' as const, termMonths: 12, endDate: date('2027-08-31'),
  startDate: date('2026-09-01'), movedInAt: date('2026-09-01'),
  endedAt: null, room: { code: '203' }, ...override,
});
interface Conversation {
  id: number;
  buildingId: number | null;
  archivedAt?: Date | null;
  tenantId: number;
  createdAt: Date;
  lastExchangeAt: Date;
  tenantLastReadAt: Date | null;
  staffLastReadAt?: Date | null;
}
type StoredMessage = {
  id: number;
  conversationId: number;
  kind: 'TEXT' | 'SYSTEM';
  senderId: number | null;
  sender: { fullName: string } | null;
  body: string | null;
  imageAssetId: string | null;
  replyToMessageId?: number;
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

type Notice = { userId: number; kind: 'CHAT_MESSAGE'; link: string; title: string; createdAt: Date; readAt: Date | null };
type Assignment = { id: number; isActive: boolean; fullName: string };
type ChatWhere = {
  id?: number | { in: number[] }; tenantId?: number; buildingId?: number; lastExchangeAt?: { gte: Date };
  OR?: Array<{
    building?: { manager: { id: number; role: 'MANAGER'; isActive: boolean } };
    messages?: { some: { senderId: number; kind: string; sender: { role: 'MANAGER'; isActive: boolean } } };
  }>;
};

describe('CP-2 and CP-3 manager chat over HTTP', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let conversations: Conversation[];
  let messages: StoredMessage[];
  let contracts: ChatContract[];
  let assignments: Map<number, Assignment>;
  let notifications: Notice[];
  let beforeWriteCommit: (() => void) | undefined;
  let disabled: Set<number>;
  let disableAtMappingLock: number | undefined;
  const sendMail = vi.fn<(mail: Mail) => Promise<void>>().mockResolvedValue(undefined);

  function matchesChat(row: Conversation, where: ChatWhere) {
    if (typeof where.id === 'number' && where.id !== row.id) return false;
    if (typeof where.id === 'object' && !where.id.in.includes(row.id)) return false;
    if (where.tenantId !== undefined && where.tenantId !== row.tenantId) return false;
    if (where.buildingId !== undefined && where.buildingId !== row.buildingId) return false;
    if (where.lastExchangeAt && row.lastExchangeAt < where.lastExchangeAt.gte) return false;
    const manager = row.buildingId === null ? undefined : assignments.get(row.buildingId);
    return !where.OR || where.OR.some(rule => {
      if (rule.building) return manager?.id === rule.building.manager.id
        && users.get(manager.id) === rule.building.manager.role
        && (manager.isActive && !disabled.has(manager.id)) === rule.building.manager.isActive;
      return messages.some(message => rule.messages && message.conversationId === row.id
        && message.senderId === rule.messages.some.senderId && message.kind === rule.messages.some.kind
        && users.get(message.senderId) === rule.messages.some.sender.role
        && !disabled.has(message.senderId) === rule.messages.some.sender.isActive);
    });
  }

  const buildingName = (id: number | null) => id === null ? null : id === BUILDING_A ? 'Cầu Giấy' : 'Đống Đa';

  function selectMessage(row: StoredMessage, select?: Prisma.ChatMessageSelect) {
    if (!select?.replyTo) return row;
    const source = messages.find(item => item.conversationId === row.conversationId && item.id === row.replyToMessageId);
    return { ...row, replyTo: source ?? null };
  }

  const findConversation = vi.fn((args: {
    where: ChatWhere;
    select: { messages?: { where: { id?: { lt: number } }; orderBy: { id: 'desc' }; take: number; select?: Prisma.ChatMessageSelect } };
  }) => {
    const match = conversations.find(row => matchesChat(row, args.where));
    if (!match || !args.select.messages) return match ?? null;
    const { where, orderBy, take } = args.select.messages;
    const rows = messages.filter(row => row.conversationId === match.id && (where.id === undefined || row.id < where.id.lt));
    return { messages: (orderBy.id === 'desc' ? rows.reverse() : rows).slice(0, take).map(row => selectMessage(row, args.select.messages?.select)) };
  });
  const findMessage = vi.fn(({ where }: {
    where: { id: number; conversationId: number; conversation?: { tenantId: number } };
  }) => {
    const tenantId = where.conversation?.tenantId;
    if (tenantId !== undefined && !conversations.some(row => row.id === where.conversationId && row.tenantId === tenantId)) return null;
    return messages.find(row => row.id === where.id && row.conversationId === where.conversationId) ?? null;
  });
  const updateMark = vi.fn(({ where, data }: {
    where: { id?: number; tenantId: number; buildingId?: number; archivedAt?: null;
      OR?: Array<Partial<Record<'tenantLastReadAt' | 'staffLastReadAt', null | { lt: Date }>>> };
    data: Partial<Pick<Conversation, 'tenantLastReadAt' | 'staffLastReadAt' | 'archivedAt'>>;
  }) => {
    if (data.archivedAt) {
      const rows = conversations.filter(item => item.tenantId === where.tenantId && item.buildingId === where.buildingId && !item.archivedAt);
      rows.forEach(item => { item.archivedAt = data.archivedAt; });
      return { count: rows.length };
    }
    const row = conversations.find(item => item.id === where.id && item.tenantId === where.tenantId);
    const field = data.staffLastReadAt ? 'staffLastReadAt' : 'tenantLastReadAt';
    const newTime = data[field];
    if (!row || !newTime || (where.OR && !where.OR.some(clause => {
      const condition = clause[field];
      const old = row[field] ?? null;
      return condition === null ? old === null : Boolean(condition && old && old < condition.lt);
    }))) return { count: 0 };
    row[field] = newTime;
    return { count: 1 };
  });
  const findContracts = vi.fn(({ where }: { where: { tenantId: number } }) => where.tenantId === TENANT ? contracts : []);
  const bossThread = (id: number, tenantId = TENANT, at = date('2026-11-20')): Conversation => ({
    id, buildingId: null, tenantId, createdAt: at, lastExchangeAt: at, tenantLastReadAt: null, staffLastReadAt: at,
  });
  const createConversation = vi.fn(({ data }: { data: Omit<Conversation, 'id' | 'tenantLastReadAt'> }) => {
    const row = { id: 100 + conversations.length, tenantLastReadAt: null, ...data };
    if (conversations.some(item => item.tenantId === row.tenantId && item.buildingId === row.buildingId && !item.archivedAt)) {
      throw new Error('Duplicate conversation');
    }
    conversations.push(row);
    return row;
  });
  const createMessage = vi.fn(({ data, select }: {
    data: Pick<StoredMessage, 'conversationId' | 'kind' | 'createdAt' | 'replyToMessageId'> & { body?: string; senderId?: number; imageAssetId?: string };
    select?: Prisma.ChatMessageSelect;
  }) => {
    if (data.imageAssetId && messages.some(row => row.imageAssetId === data.imageAssetId)) {
      return Promise.reject(Object.assign(new Error('Duplicate image'), { code: 'P2002', meta: { target: ['image_asset_id'] } }));
    }
    const row: StoredMessage = {
      id: (messages.at(-1)?.id ?? 0) + 1,
      imageAssetId: data.imageAssetId ?? null,
      body: data.body ?? null,
      senderId: data.senderId ?? null,
      sender: data.senderId ? { fullName: data.senderId === 2 ? 'Manager' : 'Tenant' } : null,
      replyToMessageId: data.replyToMessageId,
      conversationId: data.conversationId, kind: data.kind, createdAt: data.createdAt,
    };
    messages.push(row);
    return Promise.resolve(selectMessage(row, select));
  });
  const uploadMarkers = new Set<string>();
  const countMessages = vi.fn(({ where }: {
    where: {
      conversationId?: number; kind?: 'TEXT'; senderId?: number | { not: number }; createdAt?: { gt: Date };
      imageAssetId?: { not: null };
    };
  }) => {
    const createdAfter = where.createdAt?.gt;
    const senderId = where.senderId;
    return messages.filter(row => (
      (where.kind === undefined || row.kind === where.kind)
      && (where.conversationId === undefined || where.conversationId === row.conversationId)
      && (senderId === undefined || (typeof senderId === 'number' ? row.senderId === senderId : row.senderId !== senderId.not))
      && (createdAfter === undefined || row.createdAt > createdAfter)
      && (where.imageAssetId === undefined || row.imageAssetId !== null)
    )).length;
  });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'manager-chat-test-only-separate-from-runtime-key');
    vi.stubEnv('APP_URL', 'https://rooms.example.test');
    vi.stubEnv('CLOUDINARY_URL', 'cloudinary://chat-key:chat-secret@chat-cloud');
    const delegates = {
      contract: { findMany: findContracts },
      chatConversation: {
        findFirst: findConversation,
        findMany: ({ where, select }: { where: ChatWhere; select: { tenant?: unknown; messages?: unknown } }) => {
          const matches = conversations.filter(row => matchesChat(row, where));
          if (select.tenant) return matches.sort((a, b) => b.lastExchangeAt.getTime() - a.lastExchangeAt.getTime() || b.id - a.id)
            .map(row => ({ ...row, building: { name: buildingName(row.buildingId) }, tenant: {
              fullName: `Tenant ${row.tenantId}`,
              contracts: row.tenantId === TENANT ? contracts : [],
              chatConversations: conversations.filter(item => item.tenantId === row.tenantId).sort((a, b) => b.id - a.id),
            } }));
          if (select.messages) return matches.map(row => ({
            id: row.id, messages: messages.filter(item => item.conversationId === row.id).slice(-1),
          }));
          return matches.sort((a, b) => b.id - a.id);
        },
        create: createConversation,
        updateMany: updateMark,
        update: ({ where, data, select }: {
          where: { id: number }; data: Partial<Conversation>; select?: { archivedAt?: boolean }
        }) => {
          // The tenant chat schema deployed before the Boss migration has no archived_at column.
          if (!select || select.archivedAt) throw new Error('Column archived_at does not exist');
          Object.assign(conversations.find(row => row.id === where.id)!, data);
        },
      },
      chatMessage: { findFirst: findMessage, create: createMessage, count: countMessages,
        findMany: ({ where }: { where: { senderId: number; kind: string; createdAt: { gt: Date } } }) =>
          messages.filter(row => row.senderId === where.senderId && row.kind === where.kind && row.createdAt > where.createdAt.gt),
      },
      building: {
        findMany: ({ where }: { where: { id?: { in: number[] }; managerId?: number } }) => where.id
          ? where.id.in.map(id => ({ id, managerId: assignments.get(id)?.id ?? null, manager: assignments.get(id) }))
          : [...assignments].filter(([, manager]) => manager.id === where.managerId).map(([id]) => ({ id })),
        findUnique: ({ where }: { where: { id: number } }) => ({ name: buildingName(where.id), manager: assignments.get(where.id) }),
      },
      notification: {
        updateMany: ({ where, data }: { where: Pick<Notice, 'userId' | 'kind' | 'link'>; data: Partial<Notice> }) => {
          const rows = notifications.filter(row => row.userId === where.userId && row.kind === where.kind
            && row.link === where.link && row.readAt === null);
          rows.forEach(row => Object.assign(row, data));
          return { count: rows.length };
        },
        create: ({ data }: { data: Omit<Notice, 'readAt'> }) => notifications.push({ ...data, readAt: null }),
      },
      setting: { findUnique: () => null, findMany: () => [],
        create: ({ data }: { data: { key: string } }) => uploadMarkers.add(data.key),
        deleteMany: ({ where }: { where: { key: string } }) => uploadMarkers.delete(where.key),
      },
    };
    const locks = new Map<number, Promise<void>>();
    type Tx = typeof delegates & { $queryRaw: (sql: TemplateStringsArray, key?: number | Prisma.Sql) => Promise<unknown[]> };
    const db = {
      ...delegates,
      async $transaction(callback: (tx: Tx) => Promise<unknown>) {
        const releases: Array<() => void> = [];
        try {
          const result = await callback({
            ...delegates,
            async $queryRaw(sql, key) {
              const statement = sql.join('');
              if (statement.includes('viewing-responsibility-map')) {
                if (disableAtMappingLock !== undefined) disabled.add(disableAtMappingLock);
                return [];
              }
              if (typeof key !== 'number') {
                if (!key) throw new Error('Missing chat query parameters');
                return conversations.filter(row => key.values.includes(row.id)).flatMap(row => {
                  const count = messages.filter(item => item.conversationId === row.id && item.senderId === row.tenantId
                    && item.kind === 'TEXT' && (!row.staffLastReadAt || item.createdAt > row.staffLastReadAt)).length;
                  return count ? [{ id: row.id, count }] : [];
                });
              }
              if (statement.includes('FOR SHARE OF c')) {
                return structuredClone(findContracts({ where: { tenantId: key } }));
              }
              if (!statement.includes("pg_advisory_xact_lock(hashtext('rooms.manager-chat')")) {
                throw new Error('Unexpected SQL in chat fixture');
              }
              const previous = locks.get(key);
              const current = new Promise<void>(resolve => { releases.push(resolve); });
              locks.set(key, current);
              await previous;
              return [];
            },
          });
          if (releases.length) beforeWriteCommit?.();
          return result;
        } finally {
          releases.reverse().forEach(release => release());
        }
      },
      user: {
        findUnique: ({ where }: { where: { id: number } }) => ({
          id: where.id, role: users.get(where.id), isActive: !disabled.has(where.id),
          mustChangePassword: where.id === 6, passwordHash: '', email: `user${where.id}@rooms.example.test`,
        }),
        findFirst: () => ({ id: 1 }),
      },
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(db)
      .overrideProvider(MailerService).useValue({ send: sendMail }).compile();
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
    uploadMarkers.clear();
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (!url.endsWith('/config?settings=true')) throw new Error('Unexpected Cloudinary test request');
      return Response.json({ settings: { folder_mode: 'fixed' } });
    }));
    sendMail.mockReset().mockResolvedValue(undefined);
    assignments = new Map([
      [BUILDING_A, { id: 2, fullName: 'Manager', isActive: true }],
      [BUILDING_B, { id: 7, fullName: 'Inactive manager', isActive: false }],
    ]);
    notifications = [];
    disabled = new Set();
    disableAtMappingLock = undefined;
    beforeWriteCommit = undefined;
    conversations = [
      { id: OWN_CONVERSATION, buildingId: BUILDING_A, tenantId: TENANT, createdAt: date('2026-09-13'),
        lastExchangeAt: date('2026-09-13'), tenantLastReadAt: null },
      { id: OTHER_CONVERSATION, buildingId: BUILDING_A, tenantId: 5, createdAt: date('2026-09-13'),
        lastExchangeAt: date('2026-09-13'), tenantLastReadAt: null },
    ];
    messages = [...initialMessages];
    contracts = [lease(1, BUILDING_A)];
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function call(method: string, path: string, id = TENANT, body?: unknown, root = ROOT) {
    const authorization = id ? `Bearer ${await tokens.signAccessToken({ id, role: users.get(id)!, passwordHash: '' })}` : '';
    const result = await inProcessHttp(app, method, root + path, body, { authorization, 'Accept-Language': 'en' });
    expect(result.headers['cache-control']).toBe('no-store');
    return result;
  }

  it('CHAT-50: the customer routes require JWT, a TENANT or GUEST account, and a current password', async () => {
    const cases = [
      [0, 401, 'UNAUTHENTICATED'], [1, 403, 'FORBIDDEN'], [2, 403, 'FORBIDDEN'],
      [3, 404, 'NOT_FOUND'], [6, 403, 'PASSWORD_CHANGE_REQUIRED'],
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

  it('CHAT-52/54/56: both participants can quote a message outside the history page; POST, history and events agree', async () => {
    const excerpt = '🌿'.repeat(160);
    messages[0] = { ...messages[0], body: excerpt + 'x' };
    const firstQuote = { messageId: 1, author: 'Manager', excerpt };
    const secondQuote = { messageId: 61, author: 'Tenant', excerpt: 'I can visit' };
    const events: ManagerChatEvent[] = [];
    const subscription = app.get(ManagerChatEvents).changes.subscribe(event => events.push(event));
    try {
      const tenant = await call('POST', '/11/messages', TENANT, { body: 'I can visit', replyToMessageId: 1 });
      expect(tenant.status).toBe(201);
      expect(tenant.body).toMatchObject({ data: { message: { id: 61, mine: true, quote: firstQuote } } });
      const manager = await call('POST', '/11/messages', 2, { body: 'See you', replyToMessageId: 61 }, STAFF_ROOT);
      expect(manager.status).toBe(201);
      expect(manager.body).toMatchObject({ data: { message: { id: 62, mine: true, quote: secondQuote } } });
      expect(events).toMatchObject([
        { type: 'message', conversationId: 11, message: { quote: firstQuote } },
        { type: 'message', conversationId: 11, message: { quote: secondQuote } },
      ]);
      for (const [actor, root] of [[TENANT, ROOT], [2, STAFF_ROOT]] as const) {
        const page = await call('GET', '/11/messages?limit=2', actor, undefined, root);
        expect(page.body).toMatchObject({ data: { hasMore: true, messages: [
          { id: 62, mine: actor === 2, quote: secondQuote }, { id: 61, mine: actor === TENANT, quote: firstQuote },
        ] } });
      }
      expect(conversations[0].lastExchangeAt).toEqual(new Date(NOW.getTime() + 1));
      expect(notifications).toHaveLength(1);
    } finally {
      subscription.unsubscribe();
    }
  });

  it('CHAT-52/55/62: quoting an image-only message never discloses its private asset', async () => {
    messages[58] = { ...messages[58], body: null };
    const result = await call('POST', '/11/messages', TENANT, { body: 'This photo', replyToMessageId: 59 });
    expect(result.status).toBe(201);
    expect(result.body).toMatchObject({ data: { message: { hasImage: false,
      quote: { messageId: 59, author: 'Manager', excerpt: null } } } });
    expect(JSON.stringify(result.body)).not.toContain('private-image-asset-id');
  });

  it('CHAT-52/53: invalid source IDs, missing messages and sources from another conversation cannot create replies', async () => {
    messages.push({ ...messages[0], id: 61, conversationId: OTHER_CONVERSATION, body: 'Other tenant private message' });
    for (const [actor, root] of [[TENANT, ROOT], [2, STAFF_ROOT]] as const) {
      for (const replyToMessageId of [0, -1, 1.5, null, '1', 2_147_483_648, 61, 999]) {
        const result = await call('POST', '/11/messages', actor, { body: 'Reply', replyToMessageId }, root);
        expect(result.status).toBe(400);
        expect(result.body).toMatchObject({ error: { code: 'VALIDATION_FAILED', fields: { replyToMessageId: expect.any(String) } } });
        expect(JSON.stringify(result.body)).not.toContain('Other tenant private message');
      }
    }
    for (const [actor, root] of [[5, ROOT], [8, STAFF_ROOT]] as const) {
      const denied = await call('POST', '/11/messages', actor, { body: 'Reply', replyToMessageId: 1 }, root);
      expect(denied.status).toBe(404);
    }
    expect(createMessage).not.toHaveBeenCalled();
    expect(notifications).toHaveLength(0);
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

  it('CHAT-51, A-40: the Boss reading a managed thread leaves it unread; the manager clears it, and the Boss clears an unmanaged one', async () => {
    const boss = await call('POST', '/11/read', 1, { upToId: 59 }, STAFF_ROOT);
    expect(boss.status).toBe(200);
    expect(conversations[0].staffLastReadAt ?? null).toBeNull();

    const manager = await call('POST', '/11/read', 2, { upToId: 59 }, STAFF_ROOT);
    expect(manager.status).toBe(200);
    expect(conversations[0].staffLastReadAt).toEqual(new Date('2026-12-02T12:59:00.000Z'));

    conversations[0].staffLastReadAt = null;
    assignments.delete(BUILDING_A);
    const alone = await call('POST', '/11/read', 1, { upToId: 59 }, STAFF_ROOT);
    expect(alone.status).toBe(200);
    expect(conversations[0].staffLastReadAt).toEqual(new Date('2026-12-02T12:59:00.000Z'));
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

  it('CHAT-50: after A ends (B only on hold) the tenant writes to Boss, and A stays with staff only', async () => {
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }),
    ];
    expect((await call('GET', '')).body).toEqual({
      data: { conversation: null, manager: { name: 'Quản lý tòa nhà', isBoss: true }, canChat: true, purgeAt: null },
    });
    expect((await call('GET', '/11/messages')).status).toBe(404);
    expect((await call('POST', '/11/messages', TENANT, { body: 'Hello' })).status).toBe(404);
    const open = await call('POST', '', TENANT, { source: 'DIRECT' });
    expect(open.status).toBe(200);
    expect(open.body).toMatchObject({ data: { conversation: { id: 102, buildingId: null, buildingName: null, roomCode: null } } });
    const inbox = await call('GET', '', 1, undefined, STAFF_ROOT);
    expect(inbox.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 102, contract: null }), expect.objectContaining({ id: 11, contract: null }),
    ]));
    expect((await call('POST', '/102/messages', TENANT, { body: 'Hello' })).status).toBe(201);
    expect((await call('GET', '/102/messages', 2, undefined, STAFF_ROOT)).status).toBe(404);
    expect((await call('GET', '/102/messages', 1, undefined, STAFF_ROOT)).status).toBe(200);
    expect((await call('GET', '/11/messages', 2, undefined, STAFF_ROOT)).status).toBe(200);
  });

  it('CHAT-50: a prior renter with only a HOLD elsewhere opens a Boss thread, not one at the HOLD building', async () => {
    conversations = [];
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-03') }),
    ];
    expect((await call('GET', '')).body).toMatchObject({ data: { canChat: true, conversation: null } });
    expect((await call('POST', '', TENANT, { source: 'DIRECT' })).status).toBe(200);
    expect(createConversation).toHaveBeenCalledOnce();
    expect(conversations).toMatchObject([{ buildingId: null, tenantId: TENANT }]);
  });

  it('CHAT-50/53/57: a guest account without contracts chats with Boss only', async () => {
    const state = await call('GET', '', 3);
    expect(state.body).toEqual({
      data: { conversation: null, manager: { name: 'Quản lý tòa nhà', isBoss: true }, canChat: true, purgeAt: null },
    });
    const open = await call('POST', '', 3, { source: 'DIRECT' });
    expect(open.body).toMatchObject({ data: { conversation: { id: 102, buildingId: null } } });
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'user1@rooms.example.test' });
    expect((await call('POST', '/102/messages', 3, { body: 'Phòng còn trống không?' })).status).toBe(201);
    const manager = await call('GET', '', 2, undefined, STAFF_ROOT);
    expect(manager.body.data.map((row: { id: number }) => row.id)).not.toContain(102);
    expect((await call('GET', '/102/messages', 2, undefined, STAFF_ROOT)).status).toBe(404);
    const boss = await call('GET', '', 1, undefined, STAFF_ROOT);
    expect(boss.body.data).toContainEqual(expect.objectContaining({ id: 102, buildingId: null, buildingName: null, canChat: true }));
    expect((await call('POST', '/102/messages', 1, { body: 'Còn ạ' }, STAFF_ROOT)).status).toBe(201);
    expect(notifications).toEqual([expect.objectContaining({
      userId: 3, link: '/tro-chuyen?kenh=quan-ly&c=102', title: 'Tin nhắn mới từ quản lý Rooms',
    })]);
  });

  it('CHAT-50/53: on a HOLD the Boss thread moves to the building with its history; an old thread there is archived', async () => {
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-11-01') }),
      lease(2, BUILDING_A, { status: 'HOLD', movedInAt: null, startDate: date('2026-12-05') }),
    ];
    conversations.push(bossThread(30));
    messages.push({ id: 61, conversationId: 30, kind: 'TEXT', senderId: TENANT, sender: { fullName: 'Tenant' },
      body: 'Before renting', imageAssetId: null, createdAt: date('2026-11-20') });
    expect((await call('GET', '/30/messages', 2, undefined, STAFF_ROOT)).status).toBe(404);
    expect((await call('GET', '')).body).toMatchObject({
      data: { canChat: true, manager: { name: 'Manager', isBoss: false }, conversation: { id: 30, buildingId: BUILDING_A, roomCode: '203' } },
    });
    expect((await call('POST', '/30/messages', TENANT, { body: 'After the hold' })).status).toBe(201);
    expect(conversations.find(row => row.id === 30)).toMatchObject({ buildingId: BUILDING_A, staffLastReadAt: null, createdAt: NOW });
    expect(conversations.find(row => row.id === OWN_CONVERSATION)?.archivedAt).toEqual(NOW);
    const history = await call('GET', '/30/messages', 2, undefined, STAFF_ROOT);
    expect(history.body.data.messages.map((row: { body: string }) => row.body)).toEqual(['After the hold', 'Before renting']);
    const inbox = await call('GET', '', 2, undefined, STAFF_ROOT);
    expect(inbox.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 30, canChat: true, unread: 2, contract: { id: 2, roomId: 2032, status: 'HOLD', termMonths: 12, endDate: '2027-08-31' } }),
      expect.objectContaining({ id: OWN_CONVERSATION, canChat: false, contract: null }),
    ]));
    expect((await call('GET', '/11/messages')).status).toBe(404);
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
    const sent = await call('POST', '/11/messages', TENANT, { body: '  Xin chào  ', replyToMessageId: 62 });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ data: { message: { body: 'Xin chào',
      quote: { messageId: 62, author: null, excerpt: 'Đã chuyển từ trợ lý ảo' } } } });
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

  it('CHAT-53/61: current and participating former managers see a thread, and Boss can answer', async () => {
    const staff = (method: string, path: string, id: number, body?: unknown) => call(method, path, id, body, STAFF_ROOT);
    expect((await staff('GET', '/11/messages', 0)).status).toBe(401);
    expect((await staff('GET', '/11/messages', TENANT)).status).toBe(403);
    expect((await staff('GET', '/11/messages', 8)).status).toBe(404);
    const inbox = await staff('GET', '?buildingId=21&unread=true', 2);
    expect(inbox.status).toBe(200);
    expect(inbox.body).toMatchObject({
      data: [{ id: 11, tenantName: 'Tenant 4', buildingName: 'Cầu Giấy', roomCode: '203', lastBody: 'Message 60', unread: 30,
        contract: { id: 1, roomId: 2031, status: 'ACTIVE', termMonths: 12, endDate: '2027-08-31' } }],
      meta: { total: 1, unreadCount: 1 },
    });
    expect((await staff('GET', '?buildingId=22', 2)).body).toMatchObject({ meta: { total: 0 } });
    expect((await staff('POST', '/11/read', 2, { upToId: 60 })).status).toBe(200);
    expect((await staff('GET', '?unread=true', 1)).body).toMatchObject({ data: [], meta: { unreadCount: 0 } });
    assignments.set(BUILDING_A, { id: 7, isActive: true, fullName: 'New manager' });
    expect((await staff('GET', '?buildingId=21', 2)).body.data).toContainEqual(expect.objectContaining({ id: OWN_CONVERSATION, contract: null }));
    expect((await staff('GET', '?buildingId=21', 1)).body.data).toContainEqual(expect.objectContaining({ id: OWN_CONVERSATION, contract: expect.objectContaining({ id: 1 }) }));
    expect((await staff('GET', '/11/messages', 2)).status).toBe(200);
    expect((await staff('GET', '/11/messages', 7)).status).toBe(200);
    expect((await staff('POST', '/11/messages', 8, { body: 'Wrong manager' })).status).toBe(404);
    expect((await staff('POST', '/11/messages', 1, { body: 'Boss reply' })).status).toBe(201);
    expect(notifications).toHaveLength(1);
  });

  it('CHAT-50/53/56: old threads leave the staff inbox and deny access after a transfer', async () => {
    conversations = conversations.filter(row => row.tenantId === TENANT);
    contracts = [
      lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') }),
      lease(2, BUILDING_B, { movedInAt: date('2026-11-29') }),
    ];
    expect((await call('GET', '', 1, undefined, STAFF_ROOT)).body).toMatchObject({ data: [], meta: { total: 0 } });
    expect((await call('GET', '/11/messages', 1, undefined, STAFF_ROOT)).status).toBe(404);
    expect((await call('GET', '/11/messages/59/image', 2, undefined, STAFF_ROOT)).status).toBe(404);
  });

  it('CHAT-53: manager deactivation between JWT validation and the write cannot add participation', async () => {
    disableAtMappingLock = 2;
    const response = await call('POST', '/11/messages', 2, { body: 'Stale staff session' }, STAFF_ROOT);
    expect(response.status).toBe(404);
    expect(createMessage).not.toHaveBeenCalled();
    expect(notifications).toEqual([]);
  });

  it('CHAT-50/53: staff can read retained threads without a current contract and cannot reply', async () => {
    contracts = [lease(1, BUILDING_A, { status: 'ENDED', endedAt: date('2026-12-01') })];
    expect((await call('GET', '/11/messages', 2, undefined, STAFF_ROOT)).status).toBe(200);
    expect((await call('POST', '/11/messages', 1, { body: 'Read-only thread', replyToMessageId: 1 }, STAFF_ROOT)).status).toBe(409);
  });

  it('CHAT-57/62: staff replies update only one unread tenant notice with a link and no message text', async () => {
    const reply = (id: number) => call('POST', '/11/messages', id, { body: 'Private conversation text' }, STAFF_ROOT);
    const responses = await Promise.all([reply(1), reply(2)]);
    expect(responses.map(response => response.status)).toEqual([201, 201]);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toEqual({
      userId: TENANT, kind: 'CHAT_MESSAGE', title: 'Tin nhắn mới từ quản lý tòa Cầu Giấy',
      link: '/thue?chat=11', createdAt: new Date(NOW.getTime() + 1), readAt: null,
    });
    expect(sendMail).not.toHaveBeenCalled();
    notifications[0].readAt = NOW;
    expect((await reply(1)).status).toBe(201);
    expect(notifications).toHaveLength(2);
    expect(notifications.filter(row => row.readAt === null)).toHaveLength(1);
    await call('POST', '/11/messages', TENANT, { body: 'Tenant reply' });
    expect(notifications).toHaveLength(2);
  });

  it('CHAT-57/62: email goes out on first opening and after seven days of silence with a link only', async () => {
    conversations = [];
    messages = [];
    const open = () => call('POST', '', TENANT, { source: 'DIRECT' });
    expect((await open()).status).toBe(200);
    expect((await open()).status).toBe(200);
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'user2@rooms.example.test' });
    expect(sendMail.mock.calls[0][0].text).toContain('https://rooms.example.test/ql/tin-nhan?c=100');
    const beforeSevenDays = new Date(NOW.getTime() + 7 * 86_400_000 - 1);
    vi.setSystemTime(beforeSevenDays);
    const send = () => call('POST', '/100/messages', TENANT, { body: 'Do not email my text' });
    expect((await send()).status).toBe(201);
    expect(sendMail).toHaveBeenCalledOnce();
    vi.setSystemTime(new Date(beforeSevenDays.getTime() + 7 * 86_400_000));
    assignments.get(BUILDING_A)!.isActive = false;
    expect((await send()).status).toBe(201);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail.mock.calls[1][0].to).toBe('user1@rooms.example.test');
    expect(sendMail.mock.calls[1][0].text).not.toContain('Do not email my text');
    expect(notifications).toEqual([]);
  });

  it('CHAT-57/62: mail failure does not fail the committed send or log the provider error', async () => {
    const logger = vi.spyOn((await import('@nestjs/common')).Logger.prototype, 'warn').mockImplementation(() => {});
    try {
      sendMail.mockRejectedValue(new Error('provider echo containing private content'));
      const response = await call('POST', '/11/messages', TENANT, { body: 'Send even if mail fails' });
      expect(response.status).toBe(201);
      expect(sendMail).toHaveBeenCalledTimes(2);
      expect(logger.mock.calls.flat().join(' ')).toContain('CHAT-57: manager chat email failed');
      expect(logger.mock.calls.flat().join(' ')).not.toContain('private content');
    } finally {
      logger.mockRestore();
    }
  });

  it('CHAT-55/56: first successful photo signature marks a new thread for cloud inventory', async () => {
    conversations = [];
    messages = [];
    expect((await call('POST', '', TENANT, { source: 'DIRECT' })).status).toBe(200);
    expect(uploadMarkers.has('chat-no-upload:100')).toBe(true);
    vi.stubEnv('CLOUDINARY_URL', '');
    expect((await call('POST', '/100/photo-sign')).status).toBe(503);
    expect(uploadMarkers.has('chat-no-upload:100')).toBe(true);
    vi.stubEnv('CLOUDINARY_URL', 'cloudinary://chat-key:chat-secret@chat-cloud');
    expect((await call('POST', '/100/photo-sign')).status).toBe(200);
    expect(uploadMarkers.has('chat-no-upload:100')).toBe(false);
  });

  it('CHAT-55: attach one authorized image up to 5 MB and read it through a signed URL', async () => {
    const signed = await call('POST', '/11/photo-sign');
    expect(signed.status).toBe(200);
    const { data: upload } = signed.body as { data: { folder: string; publicId: string } };
    expect(upload).toMatchObject({ folder: 'chat/11', type: 'authenticated', backup: false, overwrite: false });
    const image = { assetId: 'attached-photo', publicId: `${upload.folder}/${upload.publicId}`, version: 10, format: 'jpg' };
    let bytes = 5 * 1024 * 1024 + 1;
    const metadata = vi.fn(() => Response.json({
      asset_id: image.assetId, public_id: image.publicId, resource_type: 'image', type: 'authenticated',
      asset_folder: upload.folder, version: image.version, format: image.format, bytes,
    }));
    vi.stubGlobal('fetch', metadata);
    expect((await call('POST', '/11/messages', TENANT, { image: [image] })).status).toBe(400);
    expect((await call('POST', '/11/messages', TENANT, { image: { ...image, publicId: image.publicId.replace('chat/11', 'chat/12') } })).status).toBe(400);
    expect(metadata).not.toHaveBeenCalled();
    expect((await call('POST', '/11/messages', TENANT, { image })).body).toMatchObject({
      error: { code: 'VALIDATION_FAILED', fields: { image: 'The image must be at most 5 MB' } },
    });
    bytes--;
    const sent = await call('POST', '/11/messages', TENANT, { image, replyToMessageId: 1 });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ data: { message: { id: 61, hasImage: true, body: null,
      quote: { messageId: 1, author: 'Manager', excerpt: 'Message 1' } } } });
    expect(JSON.stringify(sent.body)).not.toContain(image.assetId);
    expect((await call('POST', '/11/messages', TENANT, { image })).status).toBe(400);
    const url = await call('GET', '/11/messages/61/image');
    expect(url.status).toBe(200);
    expect(url.body).toMatchObject({ data: { expiresAt: '2026-12-02T12:05:00.000Z', url: expect.stringContaining('/asset/download?') } });
    expect((await call('GET', '/11/messages/61/image', 5)).status).toBe(404);
    expect((await call('GET', '/11/messages/61/image', 8, undefined, STAFF_ROOT)).status).toBe(404);
    expect((await call('GET', '/11/messages/61/image', 2, undefined, STAFF_ROOT)).status).toBe(200);
  });

  it('CHAT-55: enforces the 20-photo cap while two participants send the last slot', async () => {
    messages = messages.map((row, i) => ({ ...row, imageAssetId: i < 19 ? `asset-${i}` : null }));
    const sendPhoto = async (id: number, root: string) => {
      const signed = await call('POST', '/11/photo-sign', id, undefined, root);
      expect(signed.status).toBe(200);
      const { data } = signed.body as { data: { folder: string; publicId: string } };
      return { assetId: `photo-${id}`, publicId: `${data.folder}/${data.publicId}`, version: 10, format: 'png' };
    };
    const tenant = await sendPhoto(TENANT, ROOT);
    const staff = await sendPhoto(2, STAFF_ROOT);
    const files = new Map([[tenant.assetId, tenant], [staff.assetId, staff]]);
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      const image = files.get(url.split('/').pop()!)!;
      return Response.json({ asset_id: image.assetId, public_id: image.publicId, version: 10,
        format: 'png', resource_type: 'image', type: 'authenticated', bytes: 10 });
    }));
    const results = await Promise.all([
      call('POST', '/11/messages', TENANT, { image: tenant }),
      call('POST', '/11/messages', 2, { image: staff }, STAFF_ROOT),
    ]);
    expect(results.map(item => item.status).sort((a, b) => a - b)).toEqual([201, 400]);
    expect((await call('POST', '/11/photo-sign')).status).toBe(400);
  });

  it('CHAT-55: an authorized upload without Cloudinary config yields UPLOAD_NOT_CONFIGURED', async () => {
    vi.stubEnv('CLOUDINARY_URL', '');
    try {
      const response = await call('POST', '/11/photo-sign');
      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ error: { code: 'UPLOAD_NOT_CONFIGURED' } });
    } finally {
      vi.stubEnv('CLOUDINARY_URL', 'cloudinary://chat-key:chat-secret@chat-cloud');
    }
  });

  it('CHAT-54: REST changes publish after commit and a rejected write does not publish', async () => {
    const received: ManagerChatEvent[] = [];
    const subscription = app.get(ManagerChatEvents).changes.subscribe(event => received.push(event));
    try {
      beforeWriteCommit = () => { throw new Error('Simulated failed commit'); };
      expect((await call('POST', '/11/messages', TENANT, { body: 'Rolled back' })).status).toBe(500);
      expect(received).toEqual([]);

      beforeWriteCommit = () => { expect(received).toEqual([]); };
      expect((await call('POST', '/11/messages', TENANT, { body: 'Committed message' })).status).toBe(201);
      expect(received).toEqual([expect.objectContaining({ type: 'message', conversationId: 11, senderId: TENANT,
        message: expect.objectContaining({ body: 'Committed message' }) })]);
    } finally {
      subscription.unsubscribe();
    }
  });
});
