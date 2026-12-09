import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { SendTeamMessageDto } from './dto/team-chat.dto.js';
import { BOT_COMMAND } from './team-bot-prompt.js';
import { dmBotName } from './team-dm-memory.js';
import { TEAM_MEMBER_WHERE } from './team-membership.js';

export function isGroupBotCommand(body: string | null, payload: unknown): boolean {
  if (!body?.startsWith('@')) return false;
  if (payload && typeof payload === 'object') {
    if ('mentions' in payload && Array.isArray(payload.mentions) && payload.mentions.some((entry: unknown) =>
      entry && typeof entry === 'object' && 'start' in entry && entry.start === 0)) return false;
    if ('botCommand' in payload && payload.botCommand === true) return true;
  }
  return BOT_COMMAND.test(body);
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

// Resolve a personal handle once, when the message is written. Later renames cannot change its meaning.
export async function groupMessagePayload(tx: Prisma.TransactionClient, dto: SendTeamMessageDto, senderId: number) {
  const tags = await groupMentionPayload(tx, dto, senderId);
  if (!dto.body?.startsWith('@') || tags?.mentions[0]?.start === 0 || BOT_COMMAND.test(dto.body)) return tags;
  const dm = await tx.teamThread.findFirst({ where: { kind: 'BOT_DM', userId: senderId }, select: { botMemory: true } });
  const name = dmBotName(dm?.botMemory);
  if (!name) return tags;
  const text = dto.body.slice(1).normalize('NFC');
  const prefix = text.slice(0, name.length);
  if (prefix.toLowerCase() !== name.toLowerCase() || /^[\p{L}\p{M}\p{N}_]/u.test(text.slice(prefix.length))) return tags;
  return { ...(tags ?? { type: 'bot_command' }), botCommand: true };
}
