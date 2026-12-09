import type { INestApplication } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Prisma, Role } from '@prisma/client';
import { inProcessTextHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { TeamChatEvents, type TeamMessageView } from './team-chat.events.js';
import { TeamChatGateway } from './team-chat.gateway.js';
import { TeamChatService } from './team-chat.service.js';
import { assertTeamMember, assertThreadAccess } from './team-membership.js';

// TEAM-04 over a real Socket.IO server, in process (no loopback port), with real access helpers and a fake DB.
const CONNECTION_PATH = '/socket.io/?EIO=4&transport=polling';
const GROUP = 1;
const PRIVATE = 2;
const UNKNOWN_THREAD = 99;
const BOSS = 1;
const MANAGER = 2;
const OTHER_MANAGER = 3;
const TENANT = 4;
const message: TeamMessageView = {
  id: 10, threadId: GROUP, kind: 'TEXT', mine: false, senderId: BOSS, senderName: 'Boss', body: 'Khách 203 hẹn 9h', hasImage: false,
  imageExpired: false, payload: null, proposalState: null, createdAt: '2026-12-08T02:00:00.000Z',
};

describe('TEAM-04 team Socket.IO gateway in process', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let events: TeamChatEvents;
  const engineIds: string[] = [];
  const users = new Map<number, { id: number; role: Role; isActive: boolean; mustChangePassword: boolean; passwordHash: string }>();
  const removed = new Set<number>();
  const groupMembers = new Set<number>();
  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: number } }) => users.get(where.id) ?? null,
      findFirst: async ({ where }: { where: { id: number } }) => {
        const user = users.get(where.id);
        if (!user?.isActive || removed.has(where.id) || (user.role !== 'BOSS' && user.role !== 'MANAGER')) return null;
        return { ...user, fullName: `Staff ${user.id}` };
      },
    },
    teamGroupMember: { findFirst: async ({ where }: { where: { userId: number; isActive: boolean } }) =>
      where.isActive && groupMembers.has(where.userId) ? { userId: where.userId, isActive: true } : null },
    teamThread: { findUnique: async ({ where }: { where: { id: number } }) => {
      if (where.id === GROUP) return { id: GROUP, kind: 'GROUP', userId: null };
      if (where.id === PRIVATE) return { id: PRIVATE, kind: 'STAFF_DM', userId: null, participantLowId: MANAGER, participantHighId: OTHER_MANAGER };
      if (where.id === UNKNOWN_THREAD) return { id: UNKNOWN_THREAD, kind: 'UNKNOWN', userId: null };
      return null;
    } },
  };
  const assertCanSee = vi.fn(async (userId: number, threadId: number) => {
    const tx = db as unknown as Prisma.TransactionClient;
    await assertThreadAccess(tx, await assertTeamMember(tx, userId), threadId);
  });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-team-chat-gateway-secret');
    vi.stubEnv('APP_URL', 'https://rooms.example.test');
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        TokenService, TeamChatEvents, TeamChatGateway,
        { provide: PrismaService, useValue: db },
        { provide: TeamChatService, useValue: { assertCanSee } },
      ],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = app.get(TokenService);
    events = app.get(TeamChatEvents);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    removed.clear();
    groupMembers.clear();
    groupMembers.add(MANAGER); groupMembers.add(OTHER_MANAGER);
    users.clear();
    for (const [id, role] of [[BOSS, 'BOSS'], [MANAGER, 'MANAGER'], [OTHER_MANAGER, 'MANAGER'], [TENANT, 'TENANT']] as const) {
      users.set(id, { id, role, isActive: true, mustChangePassword: false, passwordHash: `initial-${id}` });
    }
  });

  afterEach(async () => {
    await Promise.all(engineIds.splice(0).map(sid => writePacket(sid, '1')));
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  const tokenFor = (id: number) => tokens.signAccessToken(users.get(id)!);
  const path = (sid: string) => `${CONNECTION_PATH}&sid=${encodeURIComponent(sid)}`;
  const writePacket = (sid: string, text: string) => inProcessTextHttp(app, 'POST', path(sid), { text, contentType: 'text/plain' });

  async function poll(sid: string) {
    const response = await inProcessTextHttp(app, 'GET', path(sid));
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    return response.body.split('\x1e');
  }

  async function connect(token?: string, namespace = '/team') {
    const hello = await inProcessTextHttp(app, 'GET', CONNECTION_PATH, undefined, { Origin: 'https://rooms.example.test' });
    expect(hello.status).toBe(200);
    const { sid } = JSON.parse(hello.body.slice(1)) as { sid: string };
    engineIds.push(sid);
    const prefix = namespace === '/' ? '40' : `40${namespace},`;
    expect((await writePacket(sid, prefix + JSON.stringify({ token }))).status).toBe(200);
    return { sid, packets: await poll(sid) };
  }

  const emitted = (event: string, data: unknown) => `42/team,${JSON.stringify([event, data])}`;

  it('TEAM-23: a thread kind the server cannot authorize sends no private event to the Boss', async () => {
    const boss = await connect(await tokenFor(BOSS));
    events.publish({ type: 'message', threadId: UNKNOWN_THREAD, senderId: MANAGER, message: { ...message, threadId: UNKNOWN_THREAD } });
    events.publish({ type: 'read', threadId: GROUP, userId: BOSS });
    expect(await poll(boss.sid)).toEqual([emitted('read', { threadId: GROUP })]);
  });

  it('TEAM-22: bot-name refresh reaches active DM owners even outside GROUP', async () => {
    const manager = await connect(await tokenFor(MANAGER));
    groupMembers.delete(MANAGER);
    events.publish({ type: 'bot-name' });
    expect(await poll(manager.sid)).toEqual(['42/team,["bot-name"]']);
  });

  it('TEAM-01/04: refuses no token, a bad or stale token, a tenant, an inactive account and a pending password change', async () => {
    const stale = await tokenFor(MANAGER);
    users.get(MANAGER)!.passwordHash = 'changed';
    const inactive = await tokenFor(OTHER_MANAGER);
    users.get(OTHER_MANAGER)!.isActive = false;
    const pending = await tokenFor(BOSS);
    users.get(BOSS)!.mustChangePassword = true;
    for (const token of [undefined, 'invalid', stale, inactive, pending, await tokenFor(TENANT)]) {
      expect((await connect(token)).packets).toContain('44/team,{"message":"UNAUTHENTICATED"}');
    }
  });

  it('TEAM-04/07: a BOT message has mine false for Boss and every manager', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const manager = await connect(await tokenFor(MANAGER));
    const botMessage: TeamMessageView = { ...message, kind: 'BOT', senderId: null, senderName: null, body: 'Lịch hẹn mới' };

    events.publish({ type: 'message', threadId: GROUP, senderId: null, message: botMessage });
    expect(await poll(boss.sid)).toEqual([emitted('message', botMessage)]);
    expect(await poll(manager.sid)).toEqual([emitted('message', botMessage)]);
  });

  it('TEAM-04: the default namespace refuses a valid staff token', async () => {
    expect((await connect(await tokenFor(BOSS), '/')).packets).toContain('44{"message":"UNAUTHENTICATED"}');
  });

  it('TEAM-04: a committed group message reaches Boss and managers, each with its own "mine"', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const manager = await connect(await tokenFor(MANAGER));
    expect(boss.packets[0]).toMatch(/^40\/team,/);
    events.publish({ type: 'message', threadId: GROUP, senderId: BOSS, message });
    expect(await poll(boss.sid)).toEqual([emitted('message', { ...message, mine: true })]);
    expect(await poll(manager.sid)).toEqual([emitted('message', message)]);
    expect(assertCanSee).toHaveBeenCalledWith(MANAGER, GROUP);
  });

  it('TEAM-01: a manager removed from the team after connecting gets no push', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const manager = await connect(await tokenFor(MANAGER));
    removed.add(MANAGER);
    events.publish({ type: 'message', threadId: GROUP, senderId: BOSS, message });
    expect(await poll(boss.sid)).toEqual([emitted('message', { ...message, mine: true })]);
    events.publish({ type: 'read', threadId: GROUP, userId: BOSS });
    expect(await poll(boss.sid)).toEqual([emitted('read', { threadId: GROUP })]);
    // The manager's next poll returns only a noop or ping, never the message.
    const late = await Promise.race([poll(manager.sid), new Promise<string[]>(resolve => setTimeout(() => resolve([]), 60))]);
    expect(late.some(packet => packet.includes('"message"'))).toBe(false);
  });

  it('TEAM-05: a read mark is pushed only to the account that moved it', async () => {
    const manager = await connect(await tokenFor(MANAGER));
    const other = await connect(await tokenFor(OTHER_MANAGER));
    events.publish({ type: 'read', threadId: GROUP, userId: OTHER_MANAGER });
    expect(await poll(other.sid)).toEqual([emitted('read', { threadId: GROUP })]);
    events.publish({ type: 'message', threadId: GROUP, senderId: BOSS, message });
    expect(await poll(manager.sid)).toEqual([emitted('message', message)]);
  });

  it('TEAM-04/19/23: a private message reaches both managers, including outside GROUP, and only the reader gets the mark', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const sender = await connect(await tokenFor(MANAGER));
    const recipient = await connect(await tokenFor(OTHER_MANAGER));
    groupMembers.delete(OTHER_MANAGER);
    const privateMessage: TeamMessageView = {
      ...message, threadId: PRIVATE, senderId: MANAGER, senderName: 'Staff 2', body: 'Trao đổi riêng',
      hasImage: true, images: [{ position: 1, expired: false }, { position: 2, expired: false }],
    };
    events.publish({ type: 'message', threadId: PRIVATE, senderId: MANAGER, message: privateMessage });
    events.publish({ type: 'read', threadId: PRIVATE, userId: OTHER_MANAGER });
    events.publish({ type: 'read', threadId: GROUP, userId: BOSS }); // marker after the two private events
    expect(await poll(boss.sid)).toEqual([emitted('read', { threadId: GROUP })]);
    expect(await poll(sender.sid)).toEqual([emitted('message', { ...privateMessage, mine: true })]);
    expect(await poll(recipient.sid)).toEqual([emitted('message', privateMessage), emitted('read', { threadId: PRIVATE })]);
  });

  it('TEAM-01/04/23: a locked recipient disconnects before a private push', async () => {
    const recipient = await connect(await tokenFor(OTHER_MANAGER));
    users.get(OTHER_MANAGER)!.isActive = false;
    const pending = poll(recipient.sid);
    events.publish({ type: 'message', threadId: PRIVATE, senderId: MANAGER, message: {
      ...message, threadId: PRIVATE, senderId: MANAGER,
    } });
    expect(await pending).toEqual(['41/team,']);
  });

  it('TEAM-04/10: proposal state is pushed with mine false and never reaches a member who lost access', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const manager = await connect(await tokenFor(MANAGER));
    const outside = await connect(await tokenFor(OTHER_MANAGER));
    removed.add(OTHER_MANAGER);
    const card: TeamMessageView = { ...message, kind: 'TASK_PROPOSAL', senderId: null, senderName: null, mine: true,
      body: 'Đề xuất giao việc', proposalState: 'CONFIRMED', payload: { type: 'proposal', senderId: BOSS } };

    events.publish({ type: 'proposal', threadId: GROUP, message: card });

    expect(await poll(boss.sid)).toEqual([emitted('proposal', { ...card, mine: false })]);
    expect(await poll(manager.sid)).toEqual([emitted('proposal', { ...card, mine: false })]);
    expect(assertCanSee).toHaveBeenCalledWith(OTHER_MANAGER, GROUP);
    const late = await Promise.race([poll(outside.sid), new Promise<string[]>(resolve => setTimeout(() => resolve([]), 60))]);
    expect(late.some(packet => packet.includes('"proposal"'))).toBe(false);
  });

  it('TEAM-04: a revoked credential disconnects the socket before any message is forwarded', async () => {
    const manager = await connect(await tokenFor(MANAGER));
    users.get(MANAGER)!.passwordHash = 'changed-after-connect';
    const pending = poll(manager.sid);
    events.publish({ type: 'message', threadId: GROUP, senderId: BOSS, message });
    const packets = await pending;
    expect(packets).toContain('41/team,');
    expect(packets.some(packet => packet.includes('"message"'))).toBe(false);
  });

  it('TEAM-04/19: a connected manager removed only from GROUP receives neither messages nor proposals', async () => {
    const boss = await connect(await tokenFor(BOSS));
    const manager = await connect(await tokenFor(MANAGER));
    groupMembers.delete(MANAGER);
    const card: TeamMessageView = { ...message, kind: 'TASK_PROPOSAL', proposalState: 'CANCELLED', senderId: null, senderName: null };

    events.publish({ type: 'message', threadId: GROUP, senderId: BOSS, message });
    expect(await poll(boss.sid)).toEqual([emitted('message', { ...message, mine: true })]);
    events.publish({ type: 'proposal', threadId: GROUP, message: card });
    expect(await poll(boss.sid)).toEqual([emitted('proposal', { ...card, mine: false })]);
    expect(users.get(MANAGER)!.isActive).toBe(true);
    expect(assertCanSee).toHaveBeenCalledWith(MANAGER, GROUP);
    const late = await Promise.race([poll(manager.sid), new Promise<string[]>(resolve => setTimeout(() => resolve([]), 60))]);
    expect(late.some(packet => packet.includes('"message"') || packet.includes('"proposal"'))).toBe(false);
  });
});
