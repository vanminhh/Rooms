import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { SendTeamMessageDto } from './dto/team-chat.dto.js';
import { BOT_COMMAND } from './team-bot-prompt.js';
import { readTeamMemory } from './team-dm-memory.js';
import { TEAM_MEMBER_WHERE } from './team-membership.js';

export function isGroupBotCommand(body: string | null, payload: unknown): boolean {
  if (!body) return false;
  if (payload && typeof payload === 'object') {
    if ('botCommand' in payload && payload.botCommand === true) return true;
    if ('mentions' in payload && Array.isArray(payload.mentions) && payload.mentions.some((entry: unknown) =>
      entry && typeof entry === 'object' && 'start' in entry && entry.start === 0)) return false;
  }
  return BOT_COMMAND.test(body);
}

// Older stored commands used a leading handle. New sends record the exact mention
// so command parsers can retain the text on either side, even after a bot rename.
export function groupCommandText(body: string, payload: unknown, legacyName?: string | null) {
  const tag = payload && typeof payload === 'object' && 'botTag' in payload ? payload.botTag : null;
  let start = 0;
  let name = BOT_COMMAND.test(body) ? 'bot' : legacyName;
  if (tag && typeof tag === 'object' && 'start' in tag && typeof tag.start === 'number' && 'name' in tag && typeof tag.name === 'string') {
    start = tag.start;
    name = tag.name;
  }
  const tail = body.slice(start + 1).normalize('NFC');
  if (!name || body[start] !== '@' || !matchesHandle(tail, name)) return body;
  const before = body.slice(0, start).trimEnd();
  const after = tail.slice(name.length).trimStart();
  return before ? [before, after].filter(Boolean).join(' ') : after.replace(/^[,:]\s*/u, '');
}

function matchesHandle(tail: string, name: string) {
  return tail.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
    !/^[\p{L}\p{M}\p{N}_@]/u.test(tail.slice(name.length));
}

// TEAM-21: offsets are UTF-16 indices in the trimmed message, as in textarea.selectionStart.
async function groupMentionPayload(tx: Prisma.TransactionClient, { body, mentions }: SendTeamMessageDto, senderId: number) {
  if (!mentions?.length) return undefined;
  const invalid = () => new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
    fields: { mentions: 'Thẻ thành viên không còn hợp lệ. Vui lòng chọn lại người trong nhóm.' } });
  if (!body) throw invalid();
  if (mentions.some(mention => mention.userId === senderId)) {
    throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { mentions: 'Bạn chỉ có thể nhắc thành viên khác trong nhóm.' } });
  }
  const targets = await tx.user.findMany({
    where: { ...TEAM_MEMBER_WHERE, id: { in: [...new Set(mentions.map(m => m.userId))] },
      OR: [{ role: 'BOSS' }, { teamGroupMembership: { is: { isActive: true } } }] },
    select: { id: true, fullName: true },
  });
  const names = new Map(targets.map(target => [target.id, target.fullName]));
  let previousEnd = 0;
  const spans = mentions.toSorted((a, b) => a.start - b.start).map(({ userId, start }) => {
    const name = names.get(userId);
    if (!name || start < previousEnd || !body.startsWith('@' + name, start)) throw invalid();
    const end = start + 1 + name.length;
    if (/[\p{L}\p{M}\p{N}_@]$/u.test(body.slice(0, start)) || /^[\p{L}\p{M}\p{N}_]/u.test(body.slice(end))) throw invalid();
    previousEnd = end;
    return { userId, start, end };
  });
  return { type: 'mentions', mentions: spans };
}

// Resolve the team's handle once so later renames cannot change a stored message's meaning.
export async function groupMessagePayload(tx: Prisma.TransactionClient, dto: SendTeamMessageDto, senderId: number) {
  const tags = await groupMentionPayload(tx, dto, senderId);
  const body = dto.body ?? '';
  const positions = Array.from(body.matchAll(/(?<![\p{L}\p{M}\p{N}_@])@/gu), match => match.index)
    .filter(start => !tags?.mentions.some(span => start >= span.start && start < span.end));
  if (!positions.length) return tags;
  const { name } = await readTeamMemory(tx);
  for (const start of positions) {
    const tail = body.slice(start + 1).normalize('NFC');
    for (const handle of name ? [name, 'bot'] : ['bot']) {
      if (matchesHandle(tail, handle)) {
        return { ...(tags ?? { type: 'bot_command' }), botCommand: true, botTag: { start, name: handle } };
      }
    }
  }
  return tags;
}
