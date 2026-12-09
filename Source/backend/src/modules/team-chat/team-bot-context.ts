import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import type { Prisma } from '@prisma/client';

export const CONTEXT_WINDOW_MS = 12 * 60 * 60 * 1000;
export const CONTEXT_EXCHANGES = 20;
const CONTEXT_PAGE_SIZE = 50;

// TEAM-08/15: the asker's own recent exchanges with the bot, text only, oldest first.
export async function recentExchanges(tx: Prisma.TransactionClient, args: {
  threadId: number; senderId: number; beforeId: number; afterId?: number; includePhotoOnly?: boolean; now: Date; isCommand: (body: string, payload: Prisma.JsonValue) => boolean;
}): Promise<BetaMessageParam[]> {
  const commands: { id: number; body: string }[] = [];
  const since = new Date(args.now.getTime() - CONTEXT_WINDOW_MS);
  let beforeId = args.beforeId;
  while (commands.length < CONTEXT_EXCHANGES) {
    const rows = await tx.teamMessage.findMany({
      where: { threadId: args.threadId, senderId: args.senderId, kind: 'TEXT', id: { lt: beforeId, ...(args.afterId ? { gt: args.afterId } : {}) },
        createdAt: { gte: since } },
      orderBy: { id: 'desc' }, take: CONTEXT_PAGE_SIZE, select: { id: true, body: true, payload: true },
    });
    for (const { id, body, payload } of rows) {
      const text = body ?? (args.includePhotoOnly ? '[Ảnh đã gửi]' : null);
      if (!text || !args.isCommand(text, payload)) continue;
      commands.push({ id, body: text });
      if (commands.length === CONTEXT_EXCHANGES) break;
    }
    if (rows.length < CONTEXT_PAGE_SIZE) break;
    beforeId = rows[rows.length - 1].id;
  }
  if (commands.length === 0) return [];
  commands.reverse();
  const replies = await tx.teamMessage.findMany({
    where: { threadId: args.threadId, senderId: null, kind: { in: ['BOT', 'TASK_PROPOSAL'] }, id: { gt: commands[0].id } },
    orderBy: { id: 'asc' }, select: { body: true, payload: true, proposalState: true },
  });
  const commandIds = new Set(commands.map(command => command.id));
  const byCommand = new Map<number, string[]>();
  for (const reply of replies) {
    const payload = reply.payload;
    if (!reply.body || !payload || typeof payload !== 'object' || Array.isArray(payload)) continue;
    const id = payload.replyTo;
    if (typeof id !== 'number' || !Number.isInteger(id) || !commandIds.has(id)) continue;
    const bodies = byCommand.get(id) ?? [];
    bodies.push(reply.proposalState ? `${reply.body}\nTrạng thái thẻ: ${reply.proposalState}` : reply.body);
    byCommand.set(id, bodies);
  }
  const context: BetaMessageParam[] = [];
  for (const command of commands) {
    const bodies = byCommand.get(command.id);
    if (!bodies?.length) continue;
    context.push({ role: 'user', content: command.body }, { role: 'assistant', content: bodies.join('\n') });
  }
  return context;
}
