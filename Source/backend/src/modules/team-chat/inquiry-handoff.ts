import type { Prisma } from '@prisma/client';
import type { TeamBotService } from './team-bot.service.js';
import type { TeamMember } from './team-membership.js';
import { taskProposalText, type TaskProposalPayload } from './team-text.js';

const syntax = 'Bạn gửi “Giao yêu cầu #123 cho Nguyễn Minh” với mã yêu cầu và tên quản lý hoặc mã tòa thực tế nhé.';
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim();

// Handle an explicit inquiry handoff before ordinary task generation, in the authenticated message transaction.
export async function inquiryHandoff(tx: Prisma.TransactionClient, bot: TeamBotService, member: TeamMember,
  threadId: number, replyTo: number, body: string) {
  const text = fold(body);
  // Ordinary tenant requests (repairs, renewals, etc.) and usage questions belong to the usual assistant.
  if (!/\b(?:giao|chuyen|phan cong|them task|tao task)\b[^\n]*?\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*\d+\b/.test(text) ||
      /\b(?:huong dan|cach nao|lam sao|dung giao|dung chuyen|khong giao|khong chuyen)\b|\?$/u.test(text)) return null;
  const reply = (line: string) => bot.insertBot(tx, threadId, line, { replyTo });
  if (member.role !== 'BOSS') return reply('Chỉ Boss có thể chuyển yêu cầu khách cho quản lý.');
  const match = /\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*([1-9]\d*)\s+(?:cho|toi|den)\s+@?(.+?)\s*[.!]?$/u.exec(text);
  const references = text.match(/\b(?:yeu cau|ho so khach)(?:\s+(?:tu van|khach|so|ma))*\s*#?\s*\d+|#\s*\d+/gu);
  if (!match || Number(match[1]) > 2147483647 || references?.length !== 1) return reply(syntax);
  const inquiryId = Number(match[1]);
  const inquiry = await tx.publicInquiry.findFirst({
    where: { id: inquiryId, recipientId: member.id, status: 'PENDING', taskId: null }, select: { id: true },
  });
  if (!inquiry) return reply(`Yêu cầu #${inquiryId} hiện không chờ Boss phân công.`);
  const target = match[2].trim();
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
  if (candidates.length !== 1) return reply('Mình chưa xác định được một quản lý đang hoạt động. ' + syntax);
  const assignee = candidates[0];
  const payload: TaskProposalPayload = {
    type: 'proposal', action: 'CREATE', senderId: member.id, replyTo, inquiryId,
    assigneeId: assignee.id, assigneeName: assignee.fullName, title: `Liên hệ khách theo yêu cầu #${inquiryId}`,
    repeat: 'NONE', dueDate: null, buildingId: null, buildingCode: null,
  };
  return bot.postProposal(tx, taskProposalText(payload), payload, threadId);
}
