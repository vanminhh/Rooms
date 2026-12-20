import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages.js';
import type { Prisma } from '@prisma/client';

export const CONTEXT_WINDOW_MS = 12 * 60 * 60 * 1000;
export const CONTEXT_EXCHANGES = 20;
const CONTEXT_PAGE_SIZE = 50;
export const NOTICE_WINDOW_MS = 30 * 60 * 1000;
export const NOTICE_LIMIT = 3;
const NOTICE_TYPES = ['public_inquiry', 'viewing_notice', 'viewing_assigned'];

// TEAM-08 (owner 17/12/2026): "giao task này" without a reply needs the notices the bot has just posted.
// Phone numbers are masked because the model only has to name the work, not call the customer.
export async function recentNotices(tx: Prisma.TransactionClient,
  args: { threadId: number; beforeId: number; now: Date }): Promise<string[]> {
  const rows = await tx.teamMessage.findMany({
    where: { threadId: args.threadId, senderId: null, kind: 'BOT', id: { lt: args.beforeId },
      createdAt: { gte: new Date(args.now.getTime() - NOTICE_WINDOW_MS) } },
    orderBy: { id: 'desc' }, take: CONTEXT_PAGE_SIZE, select: { body: true, payload: true },
  });
  const notices: string[] = [];
  for (const { body, payload } of rows) {
    if (!body || !payload || typeof payload !== 'object' || Array.isArray(payload)) continue;
    if (typeof payload.type !== 'string' || !NOTICE_TYPES.includes(payload.type)) continue;
    notices.push(body.replace(/\d{9,11}/gu, '***'));
    if (notices.length === NOTICE_LIMIT) break;
  }
  return notices.reverse();
}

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
