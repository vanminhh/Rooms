import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TEAM_MESSAGE_SELECT } from './team-chat.service.js';

const GROUP = 7;
const BODY = 'Lịch hẹn mới\nKhách: Nguyễn Văn A · 0900000004';
const CREATED_AT = new Date('2026-12-08T03:00:00.000Z');

function setup() {
  const row = {
    id: 11, threadId: GROUP, kind: 'BOT' as const, senderId: null, body: BODY,
    imageAssetId: null, imageDeletedAt: null, payload: null, proposalState: null, createdAt: CREATED_AT, sender: null,
  };
  const calls: string[] = [];
  const tx = {
    teamThread: {
      findFirst: vi.fn(async (): Promise<{ id: number } | null> => ({ id: GROUP })),
      create: vi.fn(async () => ({ id: GROUP })),
    },
    teamMessage: { create: vi.fn(async () => { calls.push('insert'); return row; }) },
  };
  const prisma = {
    $transaction: vi.fn(async (work: (client: typeof tx) => Promise<typeof row>) => {
      calls.push('begin');
      const message = await work(tx);
      calls.push('commit');
      return message;
    }),
  };
  const events = new TeamChatEvents();
  const publish = vi.spyOn(events, 'publish');
  const subscription = events.changes.subscribe(() => calls.push('publish'));
  const service = new TeamBotService(prisma as unknown as PrismaService, events);
  return { service, prisma, tx, publish, calls, subscription };
}

describe('BE-TEAM-05 TeamBotService', () => {
  it('TEAM-02/04/07: saves a BOT without sender or image in the GROUP and publishes once after commit', async () => {
    const { service, prisma, tx, publish, calls, subscription } = setup();
    await service.postToGroup(BODY);
    subscription.unsubscribe();

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.teamThread.findFirst).toHaveBeenCalledExactlyOnceWith({ where: { kind: 'GROUP' }, select: { id: true } });
    expect(tx.teamThread.create).not.toHaveBeenCalled();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId: GROUP, kind: 'BOT', senderId: null, body: BODY }, select: TEAM_MESSAGE_SELECT,
    });
    expect(publish).toHaveBeenCalledExactlyOnceWith({
      type: 'message', threadId: GROUP, senderId: null,
      message: {
        id: 11, threadId: GROUP, kind: 'BOT', mine: false, senderName: null, body: BODY,
        hasImage: false, imageExpired: false, payload: null, proposalState: null, createdAt: '2026-12-08T03:00:00.000Z',
      },
    });
    expect(calls).toEqual(['begin', 'insert', 'commit', 'publish']);
  });

  it('TEAM-02/07: creates a missing GROUP in the message transaction', async () => {
    const { service, tx, subscription } = setup();
    tx.teamThread.findFirst.mockResolvedValueOnce(null);
    await service.postToGroup(BODY);
    subscription.unsubscribe();

    expect(tx.teamThread.create).toHaveBeenCalledExactlyOnceWith({ data: { kind: 'GROUP' }, select: { id: true } });
    expect(tx.teamMessage.create).toHaveBeenCalledOnce();
  });

  it('TEAM-04/07: a failed insert propagates without publishing', async () => {
    const { service, tx, publish, subscription } = setup();
    tx.teamMessage.create.mockRejectedValueOnce(new Error('insert failed'));
    await expect(service.postToGroup(BODY)).rejects.toThrow('insert failed');
    subscription.unsubscribe();

    expect(publish).not.toHaveBeenCalled();
  });

  it('TEAM-04/07: a failed commit propagates without publishing the inserted row', async () => {
    const { service, prisma, tx, publish, subscription } = setup();
    prisma.$transaction.mockImplementationOnce(async work => {
      await work(tx);
      throw new Error('commit failed');
    });
    await expect(service.postToGroup(BODY)).rejects.toThrow('commit failed');
    subscription.unsubscribe();

    expect(tx.teamMessage.create).toHaveBeenCalledOnce();
    expect(publish).not.toHaveBeenCalled();
  });
});
