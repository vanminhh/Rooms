import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { formatDateVn, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import type { Lang } from '../../common/i18n/locale.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RateLimiter } from '../auth/rate-limiter.js';
import { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { RequestsService } from '../requests/requests.service.js';
import { PublicRoomsService } from '../rooms/public-rooms.service.js';
import { chatTools } from './chat-tools.js';
import { ChatbotService, modelMessages } from './chatbot.service.js';
import type { ChatRequestDto } from './dto/chat.dto.js';
import { tenantChatSystem } from './tenant-chat-prompt.js';
import { tenantChatTools } from './tenant-chat-tools.js';
import { GUIDE_AREAS, pageGuideTool } from './page-guides.js';

// CHAT-31 (owner 30/11/2026): 30 questions per tenant account per hour, at most 6 model calls and 25 s per answer.
export const TENANT_CHAT_RATE_MAX = 30;
export const TENANT_CHAT_RATE_WINDOW_MS = 60 * 60 * 1000;
export const TENANT_CHAT_MAX_ITERATIONS = 6;
export const TENANT_CHAT_TIMEOUT_MS = 25_000;

@Injectable()
export class TenantChatService {
  // shortcut: in-memory, single instance only (same as the other bots); move to a shared store before running more than one instance
  private readonly limiter = new RateLimiter(TENANT_CHAT_RATE_MAX, TENANT_CHAT_RATE_WINDOW_MS);

  constructor(
    private readonly chat: ChatbotService,
    private readonly db: PrismaService,
    private readonly invoices: InvoiceQueriesService,
    private readonly contracts: ContractsService,
    private readonly requests: RequestsService,
    private readonly rooms: PublicRoomsService,
    private readonly buildings: PublicBuildingsService,
  ) {}

  // CHAT-36: nothing is stored, no audit row, message text never logged.
  async reply(dto: ChatRequestDto, user: AuthUser, lang: Lang, clientSignal?: AbortSignal): Promise<{ reply: string }> {
    const key = `user:${user.id}`;
    // isBlocked + record run without an await in between, so parallel requests cannot both pass the 30th slot.
    if (this.limiter.isBlocked(key)) throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    this.limiter.record(key);
    const { db, invoices, contracts, requests } = this;
    return this.chat.ask({
      system: tenantChatSystem(formatDateVn(todayHanoi()), dto.roomId, dto.page),
      // CHAT-34: the public room tools stay in the same assistant.
      tools: [...tenantChatTools(user, { db, invoices, contracts, requests }), ...chatTools(this.rooms, this.buildings, lang), pageGuideTool(GUIDE_AREAS.tenant)],
      messages: modelMessages(dto),
      maxIterations: TENANT_CHAT_MAX_ITERATIONS,
      timeoutMs: TENANT_CHAT_TIMEOUT_MS,
      signal: clientSignal,
    });
  }
}
