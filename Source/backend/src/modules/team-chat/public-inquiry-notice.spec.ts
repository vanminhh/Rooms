import type { Prisma } from '@prisma/client';
import { createPublicInquiryGroupMessage } from './public-inquiry-notice.js';

const form = {
  id: 35, source: 'CONTACT' as const, customerName: 'Khách Nguyễn', phone: '0912345678',
  email: 'guest@example.com', topic: 'rent', message: 'Muốn thuê phòng', building: null,
};
const boss = { id: 1, fullName: 'Boss Rooms' };
function setup(account: { id: number } | null = null) {
  const create = vi.fn(async ({ data }: { data: Prisma.TeamMessageUncheckedCreateInput }) => ({
    ...data, id: 42, createdAt: new Date('2026-12-09T11:00:00Z'), imageAssetId: null, imageDeletedAt: null,
    proposalState: null, sender: null,
  }));
  const findAccount = vi.fn().mockResolvedValue(account);
  const tx = { user: { findUnique: findAccount }, teamThread: { findFirst: vi.fn(async () => ({ id: 7 })) }, teamMessage: { create } };
  return { tx: tx as unknown as Prisma.TransactionClient, create, findAccount };
}

describe('INQ-03 / TEAM-04 public inquiry group notice', () => {
  it('adds the missing-account status to a consultation without dropping its contact details', async () => {
    const { tx, create, findAccount } = setup();
    const event = await createPublicInquiryGroupMessage(tx, form, boss);
    expect(findAccount).toHaveBeenCalledExactlyOnceWith({ where: { phone: form.phone }, select: { id: true } });
    expect(create).toHaveBeenCalledOnce();
    expect(event).toMatchObject({ type: 'message', senderId: null, threadId: 7, message: {
      kind: 'BOT', id: 42, mine: false, payload: { type: 'public_inquiry', inquiryId: 35, recipientId: 1 },
      body: ['Yêu cầu tư vấn #35', 'Khách: Khách Nguyễn · 0912345678 · Chưa có tài khoản', 'Tòa: Chưa chọn tòa',
        'Phụ trách: @Boss Rooms', 'Email: guest@example.com', 'Nhu cầu: Tư vấn & Thuê phòng', 'Nội dung: Muốn thuê phòng'].join('\n'),
    } });
  });
  it('adds the existing-account status to a quick viewing routed to a manager', async () => {
    const { tx, findAccount } = setup({ id: 20 });
    const event = await createPublicInquiryGroupMessage(tx, { ...form, source: 'QUICK_VIEWING', building: { name: 'Hà Đông' },
      email: null, message: null, topic: null }, { id: 2, fullName: 'Quản lý' });
    expect(findAccount).toHaveBeenCalledExactlyOnceWith({ where: { phone: form.phone }, select: { id: true } });
    expect(event.message.body).toBe('Đăng ký xem phòng nhanh #35\nKhách: Khách Nguyễn · 0912345678 · Đã có tài khoản\nTòa: Hà Đông\nPhụ trách: @Quản lý');
    expect(event.message.payload).toMatchObject({ inquiryId: 35, recipientId: 2 });
  });
  it('keeps identifiers and contact details when the preview reaches the 2000-character column boundary', async () => {
    const { tx } = setup();
    const event = await createPublicInquiryGroupMessage(tx, { ...form, message: '🛋'.repeat(2000) }, boss);
    expect(Array.from(event.message.body ?? '')).toHaveLength(2000);
    expect(event.message.body).toContain('0912345678 · Chưa có tài khoản');
    expect(event.message.body).toContain('Phụ trách: @Boss Rooms');
    expect(event.message.body).toMatch(/🛋…$/u);
  });
});
