import { Injectable } from '@nestjs/common';
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool.js';
import { formatDateVn, todayHanoi } from '../../common/date/today.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { DashboardService } from '../notifications/dashboard.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { ChatbotService, modelMessages } from './chatbot.service.js';
import type { ChatRequestDto } from './dto/chat.dto.js';
import { staffChatSystem } from './staff-chat-prompt.js';
import { staffChatTools } from './staff-chat-tools.js';
import { GUIDE_AREAS, pageGuideTool } from './page-guides.js';

export const STAFF_CHAT_MAX_ITERATIONS = 6;
export const STAFF_CHAT_TIMEOUT_MS = 25_000;

@Injectable()
export class StaffChatService {
  // shortcut: in-memory, single instance only (same as the public bot); move to a shared store before running more than one instance

  constructor(
    private readonly chat: ChatbotService,
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
    private readonly rooms: RoomsService,
    private readonly invoices: InvoiceQueriesService,
    private readonly contracts: ContractsService,
  ) {}

  // CHAT-22/40: read-only staff tools and page guides scoped by this account (SCOPE-02).
  tools(user: AuthUser): BetaRunnableTool[] {
    const { reports, dashboard, rooms, invoices, contracts } = this;
    return [...staffChatTools(user, { reports, dashboard, rooms, invoices, contracts }),
      pageGuideTool(user.role === 'BOSS' ? GUIDE_AREAS.boss : GUIDE_AREAS.manager)];
  }

  // CHAT-26: nothing is stored, no audit row, message text never logged. roomId is ignored (CHAT-20).
  async reply(dto: ChatRequestDto, user: AuthUser, clientSignal?: AbortSignal): Promise<{ reply: string }> {
    return this.chat.ask({
      bot: 'staff',
      system: staffChatSystem(formatDateVn(todayHanoi()), user.role, dto.page),
      tools: this.tools(user),
      messages: modelMessages(dto),
      maxIterations: STAFF_CHAT_MAX_ITERATIONS,
      timeoutMs: STAFF_CHAT_TIMEOUT_MS,
      signal: clientSignal,
    });
  }
}
