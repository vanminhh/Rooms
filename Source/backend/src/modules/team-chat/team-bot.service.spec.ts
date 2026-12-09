import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { TeamBotService } from './team-bot.service.js';
import { TeamChatEvents } from './team-chat.events.js';
import { TEAM_MESSAGE_SELECT } from './team-chat.service.js';
import type { TeamMessageRow } from './team-message-view.js';

const GROUP = 7;
const BODY = 'Lịch hẹn mới\nKhách: Nguyễn Văn A · 0900000004';
const CREATED_AT = new Date('2026-12-08T03:00:00.000Z');

function setup() {
  const row: TeamMessageRow = {
    id: 11, threadId: GROUP, kind: 'BOT', senderId: null, body: BODY,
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
  return { service, prisma, tx, publish, calls, subscription, row };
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
        id: 11, threadId: GROUP, kind: 'BOT', mine: false, senderId: null, senderName: null, body: BODY,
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

  it('TEAM-04/15: postToThread saves in the given DM, retains replyTo and publishes after commit', async () => {
    const { service, tx, row, publish, calls, subscription } = setup();
    const threadId = 25;
    const payload = { replyTo: 9 };
    tx.teamMessage.create.mockImplementationOnce(async () => { calls.push('insert'); return { ...row, threadId, payload }; });
    await service.postToThread(threadId, BODY, payload);
    subscription.unsubscribe();
    expect(tx.teamThread.findFirst).not.toHaveBeenCalled(); expect(tx.teamThread.create).not.toHaveBeenCalled();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId, kind: 'BOT', senderId: null, body: BODY, payload }, select: TEAM_MESSAGE_SELECT,
    });
    expect(publish).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'message', threadId,
      senderId: null, message: expect.objectContaining({ threadId, mine: false, payload }) }));
    expect(calls).toEqual(['begin', 'insert', 'commit', 'publish']);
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

  it('TEAM-02/04/09: a BOT notice keeps its optional undo payload and publishes after commit', async () => {
    const { service, tx, row, publish, calls, subscription } = setup();
    const payload = { type: 'task_done', taskId: 1, onDate: '2026-12-31' };
    tx.teamMessage.create.mockImplementationOnce(async () => { calls.push('insert'); return { ...row, payload }; });
    await service.postToGroup(BODY, payload);
    subscription.unsubscribe();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId: GROUP, kind: 'BOT', senderId: null, body: BODY, payload }, select: TEAM_MESSAGE_SELECT,
    });
    expect(publish.mock.calls[0][0]).toMatchObject({ message: { payload } });
    expect(calls).toEqual(['begin', 'insert', 'commit', 'publish']);
  });

  it('TEAM-02/04/09/10: postProposal uses the passed transaction and does not publish before its caller commits', async () => {
    const { service, prisma, tx, publish, subscription, row } = setup();
    const payload = { type: 'proposal', action: 'CREATE', senderId: 2, title: 'Việc' };
    tx.teamMessage.create.mockResolvedValueOnce({ ...row, kind: 'TASK_PROPOSAL', body: 'Đề xuất', payload, proposalState: 'PENDING' });
    const message = await service.postProposal(tx as unknown as Prisma.TransactionClient, 'Đề xuất', payload);
    expect(prisma.$transaction).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId: GROUP, kind: 'TASK_PROPOSAL', senderId: null, body: 'Đề xuất', payload, proposalState: 'PENDING' }, select: TEAM_MESSAGE_SELECT,
    });
    service.publishMessage(message);
    subscription.unsubscribe();
    expect(publish).toHaveBeenCalledOnce();
  });

  it('TEAM-15: insertBot uses only the caller transaction and leaves publication to the caller', async () => {
    const { service, prisma, tx, publish, subscription, row } = setup();
    const payload = { type: 'group_post', proposalId: 9 };
    tx.teamMessage.create.mockResolvedValueOnce({ ...row, payload });
    await service.insertBot(tx as unknown as Prisma.TransactionClient, GROUP, BODY, payload);
    subscription.unsubscribe();
    expect(prisma.$transaction).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled();
    expect(tx.teamThread.findFirst).not.toHaveBeenCalled();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId: GROUP, kind: 'BOT', senderId: null, body: BODY, payload }, select: TEAM_MESSAGE_SELECT,
    });
  });

  it('TEAM-15: postProposal accepts an explicit private thread without resolving GROUP or publishing', async () => {
    const { service, prisma, tx, publish, subscription, row } = setup();
    const payload = { type: 'group_post', senderId: 1, text: 'Chào nhóm', replyTo: 9 };
    tx.teamMessage.create.mockResolvedValueOnce({ ...row, threadId: 25, kind: 'TASK_PROPOSAL', payload, proposalState: 'PENDING' });
    await service.postProposal(tx as unknown as Prisma.TransactionClient, payload.text, payload, 25);
    subscription.unsubscribe();
    expect(prisma.$transaction).not.toHaveBeenCalled(); expect(publish).not.toHaveBeenCalled();
    expect(tx.teamThread.findFirst).not.toHaveBeenCalled();
    expect(tx.teamMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { threadId: 25, kind: 'TASK_PROPOSAL', senderId: null, body: 'Chào nhóm', payload, proposalState: 'PENDING' }, select: TEAM_MESSAGE_SELECT,
    });
  });
});
