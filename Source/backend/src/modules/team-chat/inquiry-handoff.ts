import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import { addDays, formatDateOnly, parseDateOnly, todayHanoi } from '../../common/date/today.js';
import type { Prisma } from '@prisma/client';
import type { TeamBotService } from './team-bot.service.js';
import type { TeamMember } from './team-membership.js';
import { taskProposalText, type TaskProposalPayload } from './team-text.js';

const syntax = 'Bạn gửi “Giao yêu cầu #123 cho Nguyễn Minh” với mã yêu cầu và tên quản lý hoặc mã tòa thực tế nhé.';
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim();

function handoffOptions(text: string) {
  const today = todayHanoi();
  const date = /\bhan\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?|hom nay|(?:ngay )?mai)\b/u.exec(text);
  let dueDate: string | null = null;
  if (date) {
    const parts = date[1].split('/');
    if (parts.length >= 2) dueDate = [parts[2] ?? today.getUTCFullYear(), parts[1].padStart(2, '0'), parts[0].padStart(2, '0')].join('-');
    else if (date[1] === 'hom nay') dueDate = formatDateOnly(today);
    else if (date[1].endsWith('mai')) dueDate = formatDateOnly(addDays(today, 1));
    else dueDate = date[1];
  }
  const daily = /\b(?:hang|moi) ngay\b/u;
  const withoutDate = date ? text.replace(date[0], '') : text;
  const target = withoutDate.replace(daily, '').replace(/\b(?:mot lan|khong han)\b/gu, '')
    .replace(/[,;.\s]+$/u, '').trim();
  return { target, repeat: daily.test(text) ? 'DAILY' as const : 'NONE' as const, dueDate,
    invalid: (dueDate !== null && (!parseDateOnly(dueDate) || dueDate < formatDateOnly(today))) || /\bhan\b/u.test(target) };
}

// Handle an explicit inquiry handoff before ordinary task generation, in the authenticated message transaction.
export async function inquiryHandoff(tx: Prisma.TransactionClient, bot: TeamBotService, member: TeamMember,
  threadId: number, replyTo: number, body: string, context: BetaMessageParam[] = [], botName?: string | null) {
  let text = fold(body).replace(/\b(giao|chuyen|phan cong)\s+#(?=\s*\d)/gu, '$1 yeu cau #');
  const previous = context.at(-1);
  const lastQuestion = previous?.role === 'assistant' && typeof previous.content === 'string' ? previous.content : '';
  const pendingId = /^Yêu cầu #(\d+) đang chờ thông tin giao việc\./u.exec(lastQuestion)?.[1];
  let continuation = false;
  if (pendingId && !/\bhủy\b/iu.test(body) && !text.includes('#') && !/\b(?:cam on|thoi|hop dong)\b|[?]/u.test(text)) {
    const prefix = botName && '@' + fold(botName) + ' ';
    const answer = (prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text.replace(/^@bot\s+/u, ''))
      .replace(/^(?:cho|giao cho)\s+/u, '');
    text = 'giao yeu cau #' + pendingId + ' cho ' + answer;
    continuation = true;
  }
  // Ordinary tenant requests (repairs, renewals, etc.) and usage questions belong to the usual assistant.
  if (!/\b(?:giao|chuyen|phan cong|them task|tao task)\b[^\n]*?\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*\d+\b/.test(text) ||
      /\b(?:huong dan|cach nao|lam sao|dung giao|dung chuyen|khong giao|khong chuyen)\b|\?$/u.test(text)) return null;
  const reply = (line: string) => bot.insertBot(tx, threadId, line, { replyTo });
  if (member.role !== 'BOSS') return reply('Chỉ Boss có thể chuyển yêu cầu khách cho quản lý.');
  const match = /\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*([1-9]\d*)\s*(?:(?:cho|toi|den)\s+@?(.+?))?\s*[.!]?$/u.exec(text);
  const references = text.match(/\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*\d+|#\s*\d+/gu);
  if (!match || Number(match[1]) > 2147483647 || references?.length !== 1) return reply(syntax);
  const inquiryId = Number(match[1]);
  const inquiry = await tx.publicInquiry.findFirst({
    where: { id: inquiryId, recipientId: member.id, status: 'PENDING', taskId: null }, select: { id: true },
  });
  if (!inquiry) return reply(`Yêu cầu #${inquiryId} hiện không chờ Boss phân công.`);
  const ask = () => reply(`Yêu cầu #${inquiryId} đang chờ thông tin giao việc. Bạn cho mình tên quản lý hoặc mã tòa, kèm hạn (ngày/tháng) và chu kỳ nếu cần. Mặc định là một lần, không hạn.`);
  if (!match[2]) return ask();
  const { target, repeat, dueDate, invalid } = handoffOptions(match[2]);
  if (invalid) return ask();
  const managers = await tx.user.findMany({
    where: { role: 'MANAGER', isActive: true }, select: {
      id: true, fullName: true, managedBuildings: { where: { isActive: true }, select: { code: true, name: true } },
    },
  });
  const buildingTerm = target.replace(/^(?:(?:quan ly|ql)\s+)?(?:toa\s+)?/u, '');
  const exact = managers.filter(m => fold(m.fullName) === target || m.managedBuildings.some(b =>
    fold(b.code) === buildingTerm || fold(b.name) === buildingTerm));
  const nameTerm = target.replace(/^(?:quan ly|ql)\s+/u, '').replace(/^@/u, '');
  const candidates = exact.length ? exact : managers.filter(m => (' ' + fold(m.fullName) + ' ').includes(' ' + nameTerm + ' '));
  if (!candidates.length && continuation) return null;
  if (candidates.length !== 1) return ask();
  const assignee = candidates[0];
  const payload: TaskProposalPayload = {
    type: 'proposal', action: 'CREATE', senderId: member.id, replyTo, inquiryId,
    assigneeId: assignee.id, assigneeName: assignee.fullName, title: `Liên hệ khách theo yêu cầu #${inquiryId}`,
    repeat, dueDate, buildingId: null, buildingCode: null,
  };
  return bot.postProposal(tx, taskProposalText(payload), payload, threadId);
}
