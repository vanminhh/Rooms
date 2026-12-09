import type { Prisma, PublicInquiry } from '@prisma/client';
import type { TeamChatEvent } from './team-chat.events.js';
import { groupThreadId } from './team-membership.js';
import { TEAM_MESSAGE_SELECT, teamMessageView } from './team-message-view.js';

type Inquiry = Pick<PublicInquiry, 'id' | 'source' | 'customerName' | 'phone' | 'email' | 'topic' | 'message'> & {
  building: { name: string } | null;
};

const topics: Record<string, string> = {
  rent: 'Tư vấn & Thuê phòng', technical: 'Kỹ thuật & Bảo trì',
  contract: 'Hợp đồng & Hóa đơn', feedback: 'Góp ý & Phản hồi dịch vụ',
};

// Persist with the inquiry. The caller publishes the returned event only after commit.
export async function createPublicInquiryGroupMessage(tx: Prisma.TransactionClient, inquiry: Inquiry,
  recipient: { id: number; fullName: string }): Promise<Extract<TeamChatEvent, { type: 'message' }>> {
  const threadId = await groupThreadId(tx);
  const account = await tx.user.findUnique({ where: { phone: inquiry.phone }, select: { id: true } });
  const accountStatus = account ? 'Đã có tài khoản' : 'Chưa có tài khoản';
  const lines = [
    inquiry.source === 'QUICK_VIEWING' ? `Đăng ký xem phòng nhanh #${inquiry.id}` : `Yêu cầu tư vấn #${inquiry.id}`,
    `Khách: ${inquiry.customerName} · ${inquiry.phone} · ${accountStatus}`,
    `Tòa: ${inquiry.building?.name ?? 'Chưa chọn tòa'}`,
    `Phụ trách: @${recipient.fullName}`,
  ];
  if (inquiry.email) lines.push(`Email: ${inquiry.email}`);
  if (inquiry.topic) lines.push(`Nhu cầu: ${topics[inquiry.topic] ?? inquiry.topic}`);
  if (inquiry.message) lines.push(`Nội dung: ${inquiry.message}`);
  const characters = Array.from(lines.join('\n'));
  const body = characters.length > 2000 ? characters.slice(0, 1999).join('') + '…' : characters.join('');
  const row = await tx.teamMessage.create({
    data: { threadId, kind: 'BOT', senderId: null, body,
      payload: { type: 'public_inquiry', inquiryId: inquiry.id, recipientId: recipient.id } },
    select: TEAM_MESSAGE_SELECT,
  });
  return { type: 'message', threadId, senderId: null, message: teamMessageView(row, 0) };
}
