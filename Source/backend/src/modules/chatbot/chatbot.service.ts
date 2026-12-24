import type Anthropic from '@anthropic-ai/sdk';
import type { Middleware } from '@anthropic-ai/sdk';
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool.js';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { formatDateVn, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { Lang } from '../../common/i18n/locale.js';
import { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import { PublicRoomsService } from '../rooms/public-rooms.service.js';
import { ANTHROPIC_CLIENT } from './anthropic.provider.js';
import { chatSystem } from './chat-prompt.js';
import { chatHotline, chatTools } from './chat-tools.js';
import { GUIDE_AREAS, pageGuideTool } from './page-guides.js';
import type { ChatRequestDto } from './dto/chat.dto.js';
import type { BetaMessageParam, BetaTextBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';

export const CHAT_MODEL = 'claude-haiku-5-5'; // D-49, CHAT-02
// Owner 26/11/2026: at most 4 model calls and 15 s per answer, then CHAT_UNAVAILABLE.
export const CHAT_MAX_ITERATIONS = 4;
export const CHAT_TIMEOUT_MS = 15_000;
const CHAT_MAX_TOKENS = 2048;
const CHAT_MEDIUM_MAX_TOKENS = 4096; // TEAM-24: thinking counts toward max_tokens

// CHAT-18: numbers only, never message text (CHAT-07).
function usageMeter() {
  const started = Date.now();
  const total = { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  const middleware: Middleware = async (request, next, ctx) => {
    total.calls += 1; // before the request, so a call that times out still counts
    const response = await next(request);
    const usage = (await ctx.parse<Partial<BetaMessage> | undefined>(response))?.usage;
    total.input += usage?.input_tokens ?? 0;
    total.cacheRead += usage?.cache_read_input_tokens ?? 0;
    total.cacheWrite += usage?.cache_creation_input_tokens ?? 0;
    total.output += usage?.output_tokens ?? 0;
    return response;
  };
  const line = (bot: string, result: string) => `chat usage: bot=${bot} result=${result} calls=${total.calls} ms=${Date.now() - started} ` +
    `input=${total.input} cache_read=${total.cacheRead} cache_write=${total.cacheWrite} output=${total.output}`;
  return { middleware, line };
}

const unavailable = () => new ServiceUnavailableException(ErrorCode.CHAT_UNAVAILABLE);

// CHAT-11: the image goes with the last visitor message only; earlier turns stay text.
export function modelMessages(dto: ChatRequestDto): BetaMessageParam[] {
  const last = dto.messages.length - 1;
  return dto.messages.map((m, i) => {
    if (i !== last || (!dto.image && !dto.quote)) return { role: m.role, content: m.content };
    const content: (Anthropic.Beta.BetaImageBlockParam | BetaTextBlockParam)[] = [];
    if (dto.image) content.push({ type: 'image', source: { type: 'base64', media_type: dto.image.mediaType, data: dto.image.data } });
    if (dto.quote) content.push({ type: 'text', text: 'Quoted message selected by the user: ' + JSON.stringify(dto.quote) });
    content.push({ type: 'text', text: m.content });
    return { role: m.role, content };
  });
}

function replyText(message: BetaMessage): string {
  // refusal = the model declined; tool_use = the 4-call budget ran out mid-answer (CHAT-06).
  if (message.stop_reason !== 'end_turn' && message.stop_reason !== 'max_tokens') return '';
  // Every chat shows plain text, and the model sometimes adds bold marks despite the prompt.
  return message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n').replaceAll('**', '').trim();
}

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  // shortcut: in-memory, single instance only (same as AUTH-04); move to a shared store before running more than one instance

  constructor(
    @Inject(ANTHROPIC_CLIENT) private readonly client: Anthropic | null,
    private readonly rooms: PublicRoomsService,
    private readonly buildings: PublicBuildingsService,
  ) {}

  // CHAT-07: nothing is stored and message text is never logged.
  async reply(dto: ChatRequestDto, _ip: string, lang: Lang, clientSignal?: AbortSignal): Promise<{ reply: string }> {
    return this.ask({
      bot: 'public',
      system: chatSystem(formatDateVn(todayHanoi()), dto.roomId, dto.page, this.client ? await chatHotline(this.buildings) : null),
      tools: [...chatTools(this.rooms, this.buildings, lang), pageGuideTool(GUIDE_AREAS.public)],
      messages: modelMessages(dto),
      maxIterations: CHAT_MAX_ITERATIONS,
      timeoutMs: CHAT_TIMEOUT_MS,
      signal: clientSignal,
    });
  }

  // Shared by the public bot and the staff assistant (CHAT-20): one model call loop, timeout, stop and error mapping.
  async ask(params: {
    bot: 'public' | 'staff' | 'tenant' | 'team' | 'team-dm';
    system: BetaTextBlockParam[];
    tools: BetaRunnableTool[];
    messages: BetaMessageParam[];
    maxIterations: number;
    timeoutMs: number;
    effort?: 'low' | 'medium';
    signal?: AbortSignal;
  }): Promise<{ reply: string }> {
    const { signal: clientSignal } = params;
    if (!this.client) throw unavailable();

    const meter = usageMeter();
    let result = 'failed';
    // The runner forwards middleware but its option type leaves it out; the CHAT-18 tests run the real SDK and fail if that changes.
    const options = {
      signal: clientSignal ? AbortSignal.any([AbortSignal.timeout(params.timeoutMs), clientSignal]) : AbortSignal.timeout(params.timeoutMs),
      middleware: [meter.middleware],
    };
    let message: BetaMessage;
    try {
      message = await this.client.beta.messages.toolRunner(
        {
          model: CHAT_MODEL,
          max_tokens: params.effort === 'medium' ? CHAT_MEDIUM_MAX_TOKENS : CHAT_MAX_TOKENS,
          output_config: { effort: params.effort ?? 'low' },
          // CHAT-18: also caches the conversation and tool results, so each further call of the loop rereads them cheaply.
          cache_control: { type: 'ephemeral' },
          system: params.system,
          tools: params.tools,
          messages: params.messages,
          max_iterations: params.maxIterations,
        },
        options,
      );
      result = message.stop_reason ?? 'unknown';
    } catch (error) {
      // CHAT-12: the visitor stopped or left; nobody reads this answer, so it is not logged as a failure.
      if (clientSignal?.aborted) {
        result = 'stopped';
        throw unavailable();
      }
      this.logger.warn(`chat provider failed: ${error instanceof Error ? error.name : 'unknown'}`);
      throw unavailable();
    } finally {
      this.logger.log(meter.line(params.bot, result));
    }
    const reply = replyText(message);
    if (!reply) {
      this.logger.warn(`chat gave no answer: ${message.stop_reason ?? 'unknown'}`);
      throw unavailable();
    }
    return { reply };
  }
}
