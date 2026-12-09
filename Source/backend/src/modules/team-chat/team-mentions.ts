import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { SendTeamMessageDto } from './dto/team-chat.dto.js';
import { BOT_COMMAND } from './team-bot-prompt.js';
import { TEAM_MEMBER_WHERE } from './team-membership.js';

export function isGroupBotCommand(body: string | null, payload: unknown): boolean {
  if (!BOT_COMMAND.test(body ?? '')) return false;
  if (!payload || typeof payload !== 'object' || !('type' in payload) || payload.type !== 'mentions' ||
      !('mentions' in payload) || !Array.isArray(payload.mentions)) return true;
  return !payload.mentions.some((entry: unknown) => entry && typeof entry === 'object' && 'start' in entry && entry.start === 0);
}

// TEAM-21: offsets are UTF-16 indices in the trimmed message, as in textarea.selectionStart.
export async function groupMentionPayload(tx: Prisma.TransactionClient, { body, mentions }: SendTeamMessageDto) {
  if (!mentions?.length) return undefined;
  const invalid = () => new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
    fields: { mentions: 'Thẻ thành viên không còn hợp lệ. Vui lòng chọn lại người trong nhóm.' } });
  if (!body) throw invalid();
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
