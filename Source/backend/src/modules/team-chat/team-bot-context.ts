import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import type { Prisma } from '@prisma/client';

export const CONTEXT_WINDOW_MS = 60 * 60 * 1000;
export const CONTEXT_EXCHANGES = 10;

// TEAM-08/15: the asker's own recent exchanges with the bot, text only, oldest first.
export async function recentExchanges(tx: Prisma.TransactionClient, args: {
  threadId: number; senderId: number; beforeId: number; afterId?: number; now: Date; isCommand: (body: string, payload: Prisma.JsonValue) => boolean;
}): Promise<BetaMessageParam[]> {
  const rows = await tx.teamMessage.findMany({
    where: { threadId: args.threadId, senderId: args.senderId, kind: 'TEXT', id: { lt: args.beforeId, ...(args.afterId ? { gt: args.afterId } : {}) },
      createdAt: { gte: new Date(args.now.getTime() - CONTEXT_WINDOW_MS) } },
    orderBy: { id: 'desc' }, take: 50, select: { id: true, body: true, payload: true },
  });
  const commands = rows.filter(row => row.body && args.isCommand(row.body, row.payload)).slice(0, CONTEXT_EXCHANGES).reverse();
  if (commands.length === 0) return [];
  const replies = await tx.teamMessage.findMany({
    where: { threadId: args.threadId, senderId: null, kind: { in: ['BOT', 'TASK_PROPOSAL'] }, id: { gt: commands[0].id } },
    orderBy: { id: 'asc' }, select: { body: true, payload: true },
  });
  const commandIds = new Set(commands.map(command => command.id));
  const byCommand = new Map<number, string[]>();
  for (const reply of replies) {
    const payload = reply.payload;
    if (!reply.body || !payload || typeof payload !== 'object' || Array.isArray(payload)) continue;
    const id = payload.replyTo;
    if (typeof id !== 'number' || !Number.isInteger(id) || !commandIds.has(id)) continue;
    const bodies = byCommand.get(id) ?? [];
    bodies.push(reply.body);
    byCommand.set(id, bodies);
  }
  const context: BetaMessageParam[] = [];
  for (const command of commands) {
    const bodies = byCommand.get(command.id);
    if (!bodies?.length) continue;
    context.push({ role: 'user', content: command.body! }, { role: 'assistant', content: bodies.join('\n') });
  }
  return context;
}
