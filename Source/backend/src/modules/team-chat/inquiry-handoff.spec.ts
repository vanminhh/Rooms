import type { Prisma } from '@prisma/client';
import { inquiryHandoff } from './inquiry-handoff.js';
import type { TeamBotService } from './team-bot.service.js';
import type { TeamMember } from './team-membership.js';

const boss: TeamMember = { id: 1, role: 'BOSS', fullName: 'Boss' };
const manager = { id: 8, role: 'MANAGER', fullName: 'Nguyễn Huy', managedBuildings: [{ code: 'CG01', name: 'Cầu Giấy' }] } as const;

function fixture() {
  const tx = {
    publicInquiry: { findFirst: vi.fn().mockResolvedValue({ id: 42 }) },
    user: { findMany: vi.fn().mockResolvedValue([manager]) },
  };
  const bot = { postProposal: vi.fn().mockResolvedValue({ id: 77 }), insertBot: vi.fn().mockResolvedValue({ id: 78 }) };
  const send = (body: string, actor: TeamMember = boss, threadId = 7) =>
    inquiryHandoff(tx as unknown as Prisma.TransactionClient, bot as unknown as TeamBotService, actor, threadId, 27, body);
  return { tx, bot, send };
}

describe('INQ-04 — Boss inquiry handoff command', () => {
  it.each([
    ['@Trợ lý giao yêu cầu #42 cho quản lý Huy', 7],
    ['Chuyển yêu cầu #42 cho Nguyễn Huy', 12],
    ['@Rio giao #42 cho Huy', 7],
    ['Phân công yêu cầu số 42 cho quản lý tòa CG01', 12],
  ])('posts a linked confirmation card to the originating thread for %s', async (body, thread) => {
    const { tx, bot, send } = fixture();
    await send(body, boss, thread);
    expect(tx.publicInquiry.findFirst).toHaveBeenCalledWith({
      where: { id: 42, recipientId: 1, status: 'PENDING', taskId: null }, select: { id: true },
    });
    expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { role: 'MANAGER', isActive: true } }));
    expect(bot.postProposal).toHaveBeenCalledWith(tx, expect.stringContaining('#42'), expect.objectContaining({
      action: 'CREATE', inquiryId: 42, senderId: 1, assigneeId: 8, replyTo: 27,
    }), thread);
  });

  it('INQ-04: an abbreviated follow-up keeps the original inquiry, deadline and repeat', async () => {
    const { tx, bot, send } = fixture();
    await send('Giao #42');
    const question = bot.insertBot.mock.calls[0][2] as string;
    expect(question).toContain('Yêu cầu #42');
    await inquiryHandoff(tx as unknown as Prisma.TransactionClient, bot as unknown as TeamBotService, boss, 7, 28,
      '@Rio Huy, hạn 12/12/2099, hằng ngày', [{ role: 'assistant', content: question }], 'Rio');
    expect(bot.postProposal).toHaveBeenCalledWith(tx, expect.any(String), expect.objectContaining({
      inquiryId: 42, assigneeId: 8, repeat: 'DAILY', dueDate: '2099-12-12',
    }), 7);
  });

  it('requires Boss and a single recipient and leaves an already assigned request alone', async () => {
    const { tx, bot, send } = fixture();
    const body = 'Giao yêu cầu #42 cho Huy';
    await send(body, manager);
    expect(tx.publicInquiry.findFirst).not.toHaveBeenCalled();
    tx.user.findMany.mockResolvedValueOnce([manager, { ...manager, id: 9, fullName: 'Lê Huy' }]);
    await send(body);
    tx.publicInquiry.findFirst.mockResolvedValue(null);
    await send(body);
    expect(bot.postProposal).not.toHaveBeenCalled();
    expect(bot.insertBot).toHaveBeenCalledTimes(3);
  });

  it('leaves operational tasks and how-to questions with the existing assistant', async () => {
    const { send, tx } = fixture();
    for (const body of ['Giao cho Huy xử lý yêu cầu gia hạn hợp đồng', 'Hướng dẫn giao yêu cầu #42 cho Huy']) {
      expect(await send(body)).toBeNull();
    }
    expect(tx.publicInquiry.findFirst).not.toHaveBeenCalled();
  });
  it.each(['Giao yêu cầu 12 và yêu cầu 13 cho Huy', 'Giao yêu cầu #12 và #13 cho Huy'])(
    'requests one reference before looking up any inquiry: %s', async body => {
      const { send, tx, bot } = fixture();
      await send(body);
      expect(tx.publicInquiry.findFirst).not.toHaveBeenCalled();
      expect(bot.postProposal).not.toHaveBeenCalled();
      expect(bot.insertBot).toHaveBeenCalledOnce();
    });
});
