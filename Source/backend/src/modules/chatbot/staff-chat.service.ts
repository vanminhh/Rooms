import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { formatDateVn, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { RateLimiter } from '../auth/rate-limiter.js';
import { DashboardService } from '../notifications/dashboard.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { ChatbotService, modelMessages } from './chatbot.service.js';
import type { ChatRequestDto } from './dto/chat.dto.js';
import { staffChatSystem } from './staff-chat-prompt.js';
import { staffChatTools } from './staff-chat-tools.js';
import { GUIDE_AREAS, pageGuideTool } from './page-guides.js';

// CHAT-21 (owner 29/11/2026): 60 questions per account per hour, at most 6 model calls and 25 s per answer.
export const STAFF_CHAT_RATE_MAX = 60;
export const STAFF_CHAT_RATE_WINDOW_MS = 60 * 60 * 1000;
export const STAFF_CHAT_MAX_ITERATIONS = 6;
export const STAFF_CHAT_TIMEOUT_MS = 25_000;

@Injectable()
export class StaffChatService {
  // shortcut: in-memory, single instance only (same as the public bot); move to a shared store before running more than one instance
  private readonly limiter = new RateLimiter(STAFF_CHAT_RATE_MAX, STAFF_CHAT_RATE_WINDOW_MS);

  constructor(
    private readonly chat: ChatbotService,
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
    private readonly rooms: RoomsService,
    private readonly invoices: InvoiceQueriesService,
    private readonly contracts: ContractsService,
  ) {}

  // CHAT-26: nothing is stored, no audit row, message text never logged. roomId is ignored (CHAT-20).
  async reply(dto: ChatRequestDto, user: AuthUser, clientSignal?: AbortSignal): Promise<{ reply: string }> {
    const key = `user:${user.id}`;
    // isBlocked + record run without an await in between, so parallel requests cannot both pass the 60th slot.
    if (this.limiter.isBlocked(key)) throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    this.limiter.record(key);
    const { reports, dashboard, rooms, invoices, contracts } = this;
    return this.chat.ask({
      system: staffChatSystem(formatDateVn(todayHanoi()), user.role, dto.page),
      tools: [...staffChatTools(user, { reports, dashboard, rooms, invoices, contracts }), pageGuideTool(user.role === 'BOSS' ? GUIDE_AREAS.boss : GUIDE_AREAS.manager)],
      messages: modelMessages(dto),
      maxIterations: STAFF_CHAT_MAX_ITERATIONS,
      timeoutMs: STAFF_CHAT_TIMEOUT_MS,
      signal: clientSignal,
    });
  }
}
