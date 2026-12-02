import type { Prisma } from '@prisma/client';

export const CHAT_SEND_WINDOW_MS = 3_600_000;
export const CHAT_QUOTA_PREFIX = 'chat-quota:';

export async function recentChatSends(tx: Prisma.TransactionClient, senderId: number, since: Date) {
  // Sends by this account are serialized. Read live messages first so a concurrent
  // purge is seen on at least one side, and count each conversation only once.
  const live = await tx.chatMessage.findMany({
    where: { senderId, kind: 'TEXT', createdAt: { gt: since } }, select: { conversationId: true },
  });
  const prefix = `${CHAT_QUOTA_PREFIX}${senderId}:`;
  const liveKeys = new Set(live.map(row => prefix + row.conversationId));
  const carried = await tx.setting.findMany({
    where: { key: { startsWith: prefix } }, select: { key: true, value: true },
  });
  let count = live.length;
  for (const row of carried) {
    if (liveKeys.has(row.key)) continue;
    if (!Array.isArray(row.value)) throw new Error('Invalid chat quota record');
    for (const at of row.value) {
      if (typeof at !== 'number') throw new Error('Invalid chat quota timestamp');
      if (at > since.getTime()) count++;
    }
  }
  return count;
}

// Same transaction as cascade deletion. Keep only recent times, without message IDs or content.
export async function preserveChatSends(tx: Prisma.TransactionClient, conversationId: number, since: Date) {
  const recent = await tx.chatMessage.findMany({
    where: { conversationId, kind: 'TEXT', createdAt: { gt: since } }, select: { senderId: true, createdAt: true },
  });
  const times = new Map<number, number[]>();
  for (const { senderId, createdAt } of recent) {
    if (senderId === null) throw new Error('Missing chat sender');
    const list = times.get(senderId) ?? [];
    list.push(createdAt.getTime());
    times.set(senderId, list);
  }
  for (const [senderId, value] of times) {
    await tx.setting.create({ data: { key: `${CHAT_QUOTA_PREFIX}${senderId}:${conversationId}`, value } });
  }
}
