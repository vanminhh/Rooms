import { type INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Role } from '@prisma/client';
import { inProcessTextHttp } from '../../../test/fixtures/in-process-http.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { ManagerChatEvents } from './manager-chat.events.js';
import { ManagerChatGateway } from './manager-chat.gateway.js';
import { ManagerChatService } from './manager-chat.service.js';
import type { ManagerChatActor } from './manager-chat.visibility.js';

const CONNECTION_PATH = '/socket.io/?EIO=4&transport=polling';
const THREAD = 11;
const tenantId = 1;
const managerId = 2;
const otherTenantId = 3;
const staffRow = {
  id: THREAD, buildingId: 21, buildingName: 'A', roomCode: '101', tenantName: 'Tenant',
  lastBody: 'hello', lastHasImage: false, lastExchangeAt: '2026-12-02T00:00:00.000Z',
  purgeAt: '2027-03-02T00:00:00.000Z', unread: 1, canChat: true,
};
const message = {
  id: 110, kind: 'TEXT' as const, mine: true, senderName: 'Tenant', body: 'hello', hasImage: false,
  createdAt: staffRow.lastExchangeAt,
};

describe('CHAT-54 Socket.IO gateway in process', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let events: ManagerChatEvents;
  const connectedEngineIds: string[] = [];
  const users = new Map<number, { id: number; role: Role; isActive: boolean; mustChangePassword: boolean; passwordHash: string }>();
  let managerAssigned: boolean;
  const assertConversationAccess = vi.fn((actor: ManagerChatActor, id: number) => {
    if (id !== THREAD || !(actor.id === tenantId || (actor.id === managerId && managerAssigned) || actor.role === 'BOSS')) {
      throw new NotFoundException();
    }
  });
  const staffConversationUpdate = vi.fn((actor: ManagerChatActor, id: number) => {
    assertConversationAccess(actor, id);
    return staffRow;
  });

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-manager-chat-gateway-secret');
    vi.stubEnv('APP_URL', 'https://rooms.example.test');
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        TokenService, ManagerChatEvents, ManagerChatGateway,
        { provide: PrismaService, useValue: { user: { findUnique: ({ where }: { where: { id: number } }) => users.get(where.id) ?? null } } },
        { provide: ManagerChatService, useValue: { assertConversationAccess, staffConversationUpdate } },
      ],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = app.get(TokenService);
    events = app.get(ManagerChatEvents);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    managerAssigned = true;
    users.clear();
    for (const [id, role] of [[tenantId, 'TENANT'], [managerId, 'MANAGER'], [otherTenantId, 'TENANT'], [4, 'GUEST'], [5, 'BOSS']] as const) {
      users.set(id, { id, role, isActive: true, mustChangePassword: false, passwordHash: `initial-${id}` });
    }
  });

  afterEach(async () => {
    await Promise.all(connectedEngineIds.splice(0).map(sid => writePacket(sid, '1')));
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

  async function connect(token?: string, namespace = '/chat') {
    const hello = await inProcessTextHttp(app, 'GET', CONNECTION_PATH, undefined, { Origin: 'https://rooms.example.test' });
    expect(hello.status).toBe(200);
    expect(hello.body[0]).toBe('0');
    const { sid } = JSON.parse(hello.body.slice(1)) as { sid: string };
    connectedEngineIds.push(sid);
    const prefix = namespace === '/' ? '40' : `40${namespace},`;
    expect((await writePacket(sid, prefix + JSON.stringify({ token }))).status).toBe(200);
    return { sid, packets: await poll(sid) };
  }

  async function action(sid: string, event: 'join' | 'leave', id: number) {
    expect((await writePacket(sid, `42/chat,1${JSON.stringify([event, { conversationId: id }])}`)).status).toBe(200);
    return poll(sid);
  }

  async function twoPackets(sid: string, first: Promise<string[]>) {
    const packets = await first;
    return packets.length < 2 ? [...packets, ...await poll(sid)] : packets;
  }

  it('CHAT-54: boots without listening and denies an unauthorized browser origin', async () => {
    expect((app.getHttpServer() as { listening: boolean }).listening).toBe(false);
    const response = await inProcessTextHttp(app, 'GET', CONNECTION_PATH, undefined, { Origin: 'https://untrusted.example.test' });
    expect(response.status).toBe(403);
  });

  it('CHAT-54: rejects missing, invalid and stale JWTs, inactive accounts and pending password change', async () => {
    const stale = await tokenFor(tenantId);
    users.get(tenantId)!.passwordHash = 'changed';
    const inactive = await tokenFor(otherTenantId);
    users.get(otherTenantId)!.isActive = false;
    const pending = await tokenFor(managerId);
    users.get(managerId)!.mustChangePassword = true;
    for (const token of [undefined, 'invalid', stale, inactive, pending]) {
      expect((await connect(token)).packets).toContain('44/chat,{"message":"UNAUTHENTICATED"}');
    }
    expect(assertConversationAccess).not.toHaveBeenCalled();
  });

  it('CHAT-50/54: a signed-in guest account connects for its own Boss chat', async () => {
    expect((await connect(await tokenFor(4))).packets[0]).toMatch(/^40\/chat,/);
  });

  it('CHAT-54/62: the default Socket.IO namespace denies clients even if they have a valid access JWT', async () => {
    expect((await connect(await tokenFor(tenantId), '/')).packets).toContain('44{"message":"UNAUTHENTICATED"}');
  });

  it('CHAT-54: joins authorized threads and publishes private message, inbox and read events only to their audiences', async () => {
    const tenant = await connect(await tokenFor(tenantId));
    const manager = await connect(await tokenFor(managerId));
    const other = await connect(await tokenFor(otherTenantId));
    expect(tenant.packets[0]).toMatch(/^40\/chat,/);
    expect(await action(tenant.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    expect(await action(manager.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    expect(await action(other.sid, 'join', THREAD)).toContain('43/chat,1[{"error":"NOT_FOUND"}]');
    expect(await action(other.sid, 'join', 0)).toContain('43/chat,1[{"error":"VALIDATION_FAILED"}]');

    events.publish({ type: 'message', conversationId: THREAD, senderId: tenantId, message });
    expect(await poll(tenant.sid)).toEqual([`42/chat,${JSON.stringify(['message', { ...message, conversationId: THREAD }])}`]);
    const staff = await poll(manager.sid);
    expect(staff).toContain(`42/chat,${JSON.stringify(['message', { ...message, mine: false, conversationId: THREAD }])}`);
    const inbox = staff.filter(packet => packet.includes('"conversation"'));
    expect(inbox.length ? inbox : await poll(manager.sid)).toContain(`42/chat,${JSON.stringify(['conversation', staffRow])}`);
    expect(await action(other.sid, 'leave', THREAD)).toEqual(['43/chat,1[{"ok":true}]']);

    events.publish({ type: 'read', conversationId: THREAD, upToId: 110, by: 'STAFF' });
    expect(await poll(tenant.sid)).toContain('42/chat,["read",{"conversationId":11,"upToId":110,"by":"STAFF"}]');
  });

  it('CHAT-54: rechecks a joined manager after reassignment and refuses to forward the next message', async () => {
    const manager = await connect(await tokenFor(managerId));
    expect(await action(manager.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    managerAssigned = false;
    events.publish({ type: 'message', conversationId: THREAD, senderId: tenantId, message });
    await vi.waitFor(() => expect(staffConversationUpdate).toHaveBeenCalledOnce());
    expect(await action(manager.sid, 'join', THREAD)).toEqual(['43/chat,1[{"error":"NOT_FOUND"}]']);
  });

  it('CHAT-54: a revoked credential disconnects a joined socket before forwarding any message', async () => {
    const tenant = await connect(await tokenFor(tenantId));
    expect(await action(tenant.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    users.get(tenantId)!.passwordHash = 'changed-after-join';
    const pending = poll(tenant.sid);
    events.publish({ type: 'message', conversationId: THREAD, senderId: tenantId, message });
    const packets = await pending;
    expect(packets).toContain('41/chat,');
    expect(packets.some(packet => packet.includes('"message"'))).toBe(false);
  });

  it('CHAT-54: reconnecting can join again and receives one copy of the next message', async () => {
    const token = await tokenFor(tenantId);
    const first = await connect(token);
    expect(await action(first.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    await writePacket(first.sid, '1');
    const second = await connect(token);
    expect(await action(second.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    expect(await action(second.sid, 'join', THREAD)).toContain('43/chat,1[{"ok":true}]');
    events.publish({ type: 'message', conversationId: THREAD, senderId: tenantId, message });
    expect(await poll(second.sid)).toEqual([`42/chat,${JSON.stringify(['message', { ...message, conversationId: THREAD }])}`]);
  });

  it('CHAT-54: a leave requested while access is being checked is applied after the pending join', async () => {
    const tenant = await connect(await tokenFor(tenantId));
    let finishJoin!: () => void;
    const joinGate = new Promise<void>(resolve => { finishJoin = resolve; });
    assertConversationAccess.mockImplementationOnce(() => joinGate);
    const pending = poll(tenant.sid);
    try {
      await writePacket(tenant.sid, '42/chat,1["join",{"conversationId":11}]');
      await vi.waitFor(() => expect(assertConversationAccess).toHaveBeenCalledOnce());
      await writePacket(tenant.sid, '42/chat,2["leave",{"conversationId":11}]');
    } finally {
      finishJoin();
    }
    expect(await twoPackets(tenant.sid, pending)).toEqual(['43/chat,1[{"ok":true}]', '43/chat,2[{"ok":true}]']);
    events.publish({ type: 'message', conversationId: THREAD, senderId: tenantId, message });
    expect(await action(tenant.sid, 'leave', THREAD)).toEqual(['43/chat,1[{"ok":true}]']);
    expect(assertConversationAccess).toHaveBeenCalledOnce();
  });

  it('CHAT-54: two committed read marks keep their order while the first delivery is still checking access', async () => {
    const tenant = await connect(await tokenFor(tenantId));
    await action(tenant.sid, 'join', THREAD);
    assertConversationAccess.mockClear();
    let finishDelivery!: () => void;
    const deliveryGate = new Promise<void>(resolve => { finishDelivery = resolve; });
    assertConversationAccess.mockImplementationOnce(() => deliveryGate);
    const pending = poll(tenant.sid);
    let early = false;
    try {
      events.publish({ type: 'read', conversationId: THREAD, upToId: 109, by: 'STAFF' });
      await vi.waitFor(() => expect(assertConversationAccess).toHaveBeenCalledOnce());
      events.publish({ type: 'read', conversationId: THREAD, upToId: 110, by: 'STAFF' });
      early = await Promise.race([
        pending.then(() => true),
        new Promise<boolean>(resolve => setTimeout(() => resolve(false), 40)),
      ]);
    } finally {
      finishDelivery();
    }
    expect(early).toBe(false);
    expect(await twoPackets(tenant.sid, pending)).toEqual([
      '42/chat,["read",{"conversationId":11,"upToId":109,"by":"STAFF"}]',
      '42/chat,["read",{"conversationId":11,"upToId":110,"by":"STAFF"}]',
    ]);
  });
});
