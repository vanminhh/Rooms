import { Logger, NotFoundException, type OnModuleDestroy, UnauthorizedException } from '@nestjs/common';
import { type OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Namespace, ServerOptions, Socket } from 'socket.io';
import { ErrorCode } from '../../common/errors/error-code.js';
import { loadAccessActor } from '../../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { TeamChatEvents, type TeamChatEvent, type TeamMessageView } from './team-chat.events.js';
import { TeamChatService } from './team-chat.service.js';

interface ServerEvents {
  'bot-name': () => void;
  message: (data: TeamMessageView) => void;
  proposal: (data: TeamMessageView) => void;
  read: (data: { threadId: number }) => void;
}
interface TeamSocketData { userId: number }
type TeamSocket = Socket<Record<never, never>, ServerEvents, Record<never, never>, TeamSocketData>;
type TeamNamespace = Namespace<Record<never, never>, ServerEvents, Record<never, never>, TeamSocketData>;

// Same origin policy as the manager chat socket (CHAT-54).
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
  namespace: '/team',
  path: '/socket.io',
  serveClient: false,
  maxHttpBufferSize: 4096,
  allowRequest: (req, callback) => callback(null, allowOrigin(req.headers.origin)),
  cors: { origin: (origin, callback) => callback(null, allowOrigin(origin)) },
};

// TEAM-04: push only, after commit. The team is a handful of staff, so every connected socket is a candidate
// and each delivery rechecks the token and TEAM-01 / TEAM-15; there are no client join/leave events.
@WebSocketGateway(options)
export class TeamChatGateway implements OnGatewayInit<TeamNamespace>, OnModuleDestroy {
  private readonly logger = new Logger(TeamChatGateway.name);
  private namespace?: TeamNamespace;
  private subscription?: Subscription;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly tokens: TokenService,
    private readonly db: PrismaService,
    private readonly service: TeamChatService,
    private readonly events: TeamChatEvents,
  ) {}

  afterInit(namespace: TeamNamespace): void {
    this.namespace = namespace;
    // Engine.IO polling bypasses Express middleware (LESSONS CHAT-52/54).
    namespace.server.engine.on('headers', (headers: Record<string, string>) => {
      headers['Cache-Control'] = 'no-store';
    });
    // Socket.IO creates the root namespace automatically; Rooms exposes only /chat and /team.
    namespace.server.of('/').use((_socket, next) => { next(new Error(ErrorCode.UNAUTHENTICATED)); });
    namespace.use((socket, next) => {
      void this.authenticate(socket).then(userId => {
        socket.data.userId = userId;
        next();
      }, () => { next(new Error(ErrorCode.UNAUTHENTICATED)); });
    });
    // One queue keeps a read mark from arriving before the message it follows.
    this.subscription = this.events.changes.subscribe(event => {
      this.queue = this.queue.then(() => this.push(event)).catch(() => this.logger.warn('TEAM-04: socket delivery failed'));
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
    this.namespace = undefined;
  }

  private async authenticate(socket: TeamSocket): Promise<number> {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string' || !token) throw new UnauthorizedException();
    const actor = await loadAccessActor(this.tokens, this.db, token);
    if (actor.mustChangePassword || !['MANAGER', 'BOSS'].includes(actor.role)) throw new UnauthorizedException();
    return actor.id;
  }

  private async push(event: TeamChatEvent): Promise<void> {
    const namespace = this.namespace;
    if (!namespace) return;
    await Promise.all([...namespace.sockets.values()].map(async socket => {
      if (!socket.connected) return;
      if (event.type === 'read' && socket.data.userId !== event.userId) return;
      try {
        if (await this.authenticate(socket) !== socket.data.userId) throw new UnauthorizedException();
        if (event.type === 'bot-name') {
          if (socket.connected) socket.emit('bot-name');
          return;
        }
        await this.service.assertCanSee(socket.data.userId, event.threadId);
        if (!socket.connected) return;
        if (event.type === 'message') socket.emit('message', { ...event.message, mine: event.senderId === socket.data.userId });
        else if (event.type === 'proposal') socket.emit('proposal', { ...event.message, mine: false });
        else socket.emit('read', { threadId: event.threadId });
      } catch (error) {
        if (error instanceof UnauthorizedException) socket.disconnect(true);
        else if (!(error instanceof NotFoundException)) this.logger.warn('TEAM-04: socket delivery failed');
      }
    }));
  }
}
