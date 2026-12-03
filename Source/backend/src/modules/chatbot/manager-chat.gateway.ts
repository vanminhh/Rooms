import { Logger, NotFoundException, type OnModuleDestroy, UnauthorizedException } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Namespace, ServerOptions, Socket } from 'socket.io';
import { ErrorCode } from '../../common/errors/error-code.js';
import { loadAccessActor } from '../../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { ManagerChatEvents, type ManagerChatEvent, type ManagerChatMessageView } from './manager-chat.events.js';
import { ManagerChatService } from './manager-chat.service.js';
import { isChatStaff, type ManagerChatActor } from './manager-chat.visibility.js';

const STAFF_INBOX = 'staff:inbox';
const conversationRoom = (id: number) => `conv:${id}`;
type Ack = (reply: { ok: true } | { error: ErrorCode }) => void;
type Reply = Parameters<Ack>[0];
type InboxRow = Awaited<ReturnType<ManagerChatService['staffConversationUpdate']>>;
interface ClientEvents {
  join: (input: unknown, ack?: Ack) => void;
  leave: (input: unknown, ack?: Ack) => void;
}
interface ServerEvents {
  message: (data: ManagerChatMessageView & { conversationId: number }) => void;
  read: (data: Omit<Extract<ManagerChatEvent, { type: 'read' }>, 'type'>) => void;
  conversation: (data: InboxRow) => void;
}
interface ChatSocketData { actor: ManagerChatActor }
type ChatSocket = Socket<ClientEvents, ServerEvents, Record<never, never>, ChatSocketData>;
type ChatNamespace = Namespace<ClientEvents, ServerEvents, Record<never, never>, ChatSocketData>;

function allowOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // Non-browser clients are still subject to JWT authentication.
  try {
    const url = new URL(origin);
    if (url.origin === new URL(process.env.APP_URL ?? 'http://localhost:5173').origin) return true;
    return process.env.NODE_ENV !== 'production' && url.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

const options: Partial<ServerOptions> & { namespace: string } = {
  namespace: '/chat',
  path: '/socket.io',
  serveClient: false,
  maxHttpBufferSize: 4096,
  allowRequest: (req, callback) => callback(null, allowOrigin(req.headers.origin)),
  cors: { origin: (origin, callback) => callback(null, allowOrigin(origin)) },
};

function readConversationId(input: unknown): number | undefined {
  if (!input || typeof input !== 'object' || !('conversationId' in input)) return;
  const id = input.conversationId;
  if (typeof id === 'number' && Number.isInteger(id) && id > 0 && id <= 2_147_483_647) return id;
}

@WebSocketGateway(options)
export class ManagerChatGateway implements OnGatewayInit<ChatNamespace>, OnGatewayConnection<ChatSocket>, OnModuleDestroy {
  private readonly logger = new Logger(ManagerChatGateway.name);
  private namespace?: ChatNamespace;
  private subscription?: Subscription;
  private readonly pending = new Map<number, Promise<void>>();

  constructor(
    private readonly tokens: TokenService,
    private readonly db: PrismaService,
    private readonly service: ManagerChatService,
    private readonly events: ManagerChatEvents,
  ) {}

  afterInit(namespace: ChatNamespace): void {
    this.namespace = namespace;
    namespace.server.engine.on('headers', (headers: Record<string, string>) => {
      headers['Cache-Control'] = 'no-store';
    });
    // Socket.IO creates the root namespace automatically. Rooms exposes only /chat.
    namespace.server.of('/').use((_socket, next) => { next(new Error(ErrorCode.UNAUTHENTICATED)); });
    namespace.use((socket, next) => {
      void this.authenticate(socket).then(actor => {
        socket.data.actor = actor;
        next();
      }, () => { next(new Error(ErrorCode.UNAUTHENTICATED)); });
    });
    this.subscription = this.events.changes.subscribe(event => {
      const previous = this.pending.get(event.conversationId) ?? Promise.resolve();
      const next = previous.then(() => this.push(event)).catch(() => this.logger.warn('CHAT-54: socket delivery failed'));
      this.pending.set(event.conversationId, next);
      void next.then(() => {
        if (this.pending.get(event.conversationId) === next) this.pending.delete(event.conversationId);
      });
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
    this.namespace = undefined;
    this.pending.clear();
  }

  handleConnection(socket: ChatSocket): void {
    if (isChatStaff(socket.data.actor)) void socket.join(STAFF_INBOX);
    // Nest's app-wide guards expect an HTTP request. These handlers use the same
    // access-token verifier with chat-specific authorization over Socket.IO.
    let membership = Promise.resolve();
    const changeRoom = (operation: 'join' | 'leave', input: unknown, ack?: Ack) => {
      const id = readConversationId(input);
      const reply = (result: Reply) => { if (typeof ack === 'function') ack(result); };
      if (id === undefined) {
        reply({ error: ErrorCode.VALIDATION_FAILED });
        return;
      }
      membership = membership.then(async () => {
        if (operation === 'join') reply(await this.join(socket, id));
        else {
          await socket.leave(conversationRoom(id));
          reply({ ok: true });
        }
      }).catch(() => { reply({ error: ErrorCode.INTERNAL_ERROR }); });
    };
    socket.on('join', (input, ack) => changeRoom('join', input, ack));
    socket.on('leave', (input, ack) => changeRoom('leave', input, ack));
  }

  private async authenticate(socket: ChatSocket): Promise<ManagerChatActor> {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string' || !token) throw new UnauthorizedException();
    const actor = await loadAccessActor(this.tokens, this.db, token);
    if (actor.mustChangePassword || !['TENANT', 'GUEST', 'MANAGER', 'BOSS'].includes(actor.role)) throw new UnauthorizedException();
    return { id: actor.id, role: actor.role };
  }

  private async currentActor(socket: ChatSocket): Promise<ManagerChatActor> {
    const actor = await this.authenticate(socket);
    if (actor.role !== socket.data.actor.role || actor.id !== socket.data.actor.id) throw new UnauthorizedException();
    return actor;
  }

  private async join(socket: ChatSocket, id: number): Promise<Reply> {
    try {
      await this.service.assertConversationAccess(await this.currentActor(socket), id);
      if (!socket.connected) return { error: ErrorCode.UNAUTHENTICATED };
      await socket.join(conversationRoom(id));
      return { ok: true };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        socket.disconnect(true);
        return { error: ErrorCode.UNAUTHENTICATED };
      }
      if (error instanceof NotFoundException) return { error: ErrorCode.NOT_FOUND };
      return { error: ErrorCode.INTERNAL_ERROR };
    }
  }

  private async push(event: ManagerChatEvent): Promise<void> {
    const namespace = this.namespace;
    if (!namespace) return;
    const room = conversationRoom(event.conversationId);
    const ids = new Set(event.type === 'conversation' ? [] : namespace.adapter.rooms.get(room));
    for (const id of namespace.adapter.rooms.get(STAFF_INBOX) ?? []) ids.add(id);
    await Promise.all([...ids].map(async id => {
      const socket = namespace.sockets.get(id);
      if (!socket?.connected) return;
      try {
        const actor = await this.currentActor(socket);
        const inboxRow = socket.rooms.has(STAFF_INBOX)
          ? await this.service.staffConversationUpdate(actor, event.conversationId)
          : null;
        if (!inboxRow) await this.service.assertConversationAccess(actor, event.conversationId);
        if (!socket.connected) return;
        // Room membership is only the candidate list. Recheck scope and credentials
        // on every delivery so moved leases and revoked manager roles cannot leak data.
        if (socket.rooms.has(room)) {
          if (event.type === 'message') {
            socket.emit('message', { ...event.message, mine: event.senderId === actor.id, conversationId: event.conversationId });
          } else if (event.type === 'read') {
            socket.emit('read', { conversationId: event.conversationId, upToId: event.upToId, by: event.by });
          }
        }
        if (inboxRow && socket.rooms.has(STAFF_INBOX)) socket.emit('conversation', inboxRow);
      } catch (error) {
        if (error instanceof UnauthorizedException) socket.disconnect(true);
        else if (error instanceof NotFoundException) await socket.leave(room);
        else this.logger.warn('CHAT-54: socket delivery failed');
      }
    }));
  }
}
