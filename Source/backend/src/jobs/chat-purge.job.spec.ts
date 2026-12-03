import { Reflector } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../common/prisma/prisma.service.js';
import type { ChatContract } from '../modules/chatbot/manager-chat-building.js';
import { recentChatSends } from '../modules/chatbot/manager-chat-quota.js';
import { ChatPurgeJob } from './chat-purge.job.js';

const day = 86_400_000;
const now = new Date('2026-12-02T17:00:00Z'); // Hanoi midnight
const ago = (ms: number) => new Date(now.getTime() - ms);
const lease = (buildingId: number, status: ChatContract['status'], start: Date, end: Date | null = null): ChatContract =>
  ({ id: buildingId, buildingId, status, startDate: start, movedInAt: status === 'HOLD' ? null : start, endedAt: end, room: { code: '101' } });

function fixture(lastExchangeAt = ago(91 * day), buildingId: number | null = 1) {
  let conversations = [{ id: 10, tenantId: 7, buildingId, createdAt: ago(120 * day), lastExchangeAt }];
  const contracts = [lease(1, 'ACTIVE', ago(130 * day))];
  const messages = [{ conversationId: 10, senderId: 7, kind: 'TEXT', createdAt: lastExchangeAt, imageAssetId: 'stored' }];
  const settings = new Map<string, { value: boolean | number | number[]; updatedAt: Date }>();
  const chatConversation = {
    groupBy: () => conversations.length ? [{ tenantId: 7 }] : [],
    findMany: () => conversations,
    delete: ({ where }: { where: { id: number } }) => {
      conversations = conversations.filter(row => row.id !== where.id);
      for (let i = messages.length - 1; i >= 0; i--) if (messages[i].conversationId === where.id) messages.splice(i, 1);
    },
  };
  const setting = {
    findUnique: ({ where }: { where: { key: string } }) => settings.get(where.key) ?? null,
    create: ({ data }: { data: { key: string; value: number | number[] } }) => settings.set(data.key, { value: data.value, updatedAt: now }),
    findMany: ({ where }: { where: { key: { startsWith: string }; updatedAt?: { lte: Date } } }) =>
      [...settings].filter(([key, row]) => key.startsWith(where.key.startsWith) && (!where.updatedAt || row.updatedAt <= where.updatedAt.lte))
        .map(([key, row]) => ({ key, value: row.value })),
    deleteMany: ({ where }: { where: { key: string | { startsWith: string }; updatedAt?: { lt: Date } } }) => {
      for (const [key, row] of settings) {
        if ((typeof where.key === 'string' ? where.key === key : key.startsWith(where.key.startsWith))
            && (!where.updatedAt || row.updatedAt < where.updatedAt.lt)) settings.delete(key);
      }
    },
  };
  const chatMessage = {
    findMany: ({ where }: { where: { conversationId?: number; senderId?: number; kind?: string; createdAt?: { gt: Date }; imageAssetId?: unknown } }) =>
      messages.filter(row => (where.conversationId === undefined || row.conversationId === where.conversationId)
        && (where.senderId === undefined || row.senderId === where.senderId) && (!where.kind || row.kind === where.kind)
        && (!where.createdAt || row.createdAt > where.createdAt.gt) && (!where.imageAssetId || row.imageAssetId)),
  };
  const tx = { chatConversation, chatMessage, setting,
    $queryRaw: (parts: TemplateStringsArray) => parts.join('').includes('FOR SHARE OF c') ? contracts : [],
  } as unknown as Prisma.TransactionClient;
  const db = { chatConversation, chatMessage, setting, $transaction: (work: (tx: Prisma.TransactionClient) => unknown) => work(tx) } as unknown as PrismaService;
  const tagged = new Set(['orphan', 'stored']);
  const destroyed: string[] = [];
  const api = vi.fn((url: URL | string, options: RequestInit) => {
    if (options.method === 'POST') {
      const id = (options.body as URLSearchParams).get('asset_id')!;
      destroyed.push(id);
      tagged.delete(id);
      return Promise.resolve(Response.json({ result: 'ok' }));
    }
    expect(new URL(url).pathname).toBe('/v1_1/chat-dev/resources/image/tags/rooms-manager-chat-10');
    return Promise.resolve(Response.json({ resources: [...tagged].map(asset_id => ({
      type: 'authenticated', asset_id, public_id: `chat/10/photo-7-${asset_id}`,
    })) }));
  });
  vi.stubEnv('CLOUDINARY_URL', 'cloudinary://key:secret@chat-dev');
  vi.stubGlobal('fetch', api);
  return { job: new ChatPurgeJob(db), contracts, tx, messages, settings, tagged, destroyed, api, conversations: () => conversations };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('CP-7 chat retention', () => {
  it('CHAT-50/56: a private Boss thread survives a building change and expires after 90 days', async () => {
    const f = fixture(ago(day), null);
    await f.job.run(now);
    expect(f.conversations()).toHaveLength(1);
    expect(f.api).not.toHaveBeenCalled();
    await f.job.run(new Date(now.getTime() + 90 * day));
    expect(f.conversations()).toHaveLength(0);
  });

  it('CHAT-50/56: after a lease ends the building thread stays beside the Boss thread; an archived one expires at 90 days', async () => {
    const f = fixture(ago(day), 1);
    f.contracts[0] = lease(1, 'ENDED', ago(130 * day), ago(3 * day));
    f.conversations().push(
      { id: 11, tenantId: 7, buildingId: null, createdAt: ago(2 * day), lastExchangeAt: ago(2 * day) },
      { id: 12, tenantId: 7, buildingId: 1, archivedAt: ago(5 * day), createdAt: ago(100 * day), lastExchangeAt: ago(80 * day) } as never,
    );
    f.settings.set('chat-no-upload:12', { value: true, updatedAt: now });
    await f.job.run(now);
    expect(f.conversations().map(row => row.id)).toEqual([10, 11, 12]);
    await f.job.run(new Date(now.getTime() + 11 * day));
    expect(f.conversations().map(row => row.id)).toEqual([10, 11]);
    expect(f.api).not.toHaveBeenCalled();
  });

  it('CHAT-56: 03:30 Hanoi cron, startup catch-up, and inert test bootstrap', () => {
    const method = Object.getOwnPropertyDescriptor(ChatPurgeJob.prototype, 'scheduled')!.value as Function;
    expect(new Reflector().get('SCHEDULE_CRON_OPTIONS', method)).toMatchObject({ cronTime: '30 3 * * *', timeZone: 'Asia/Ho_Chi_Minh' });
    const { job } = fixture();
    const scheduled = vi.spyOn(job, 'scheduled').mockResolvedValue();
    job.onApplicationBootstrap();
    expect(scheduled).not.toHaveBeenCalled();
    vi.stubEnv('NODE_ENV', 'development');
    job.onApplicationBootstrap();
    expect(scheduled).toHaveBeenCalledTimes(1);
  });

  it.each(['2026-12-02T17:00:00Z', '2026-12-03T16:59:00Z'])('CHAT-56: keeps exact 90-day boundary, purges one minute later at %s', async iso => {
    const boundary = new Date(iso);
    const f = fixture(new Date(boundary.getTime() - 90 * day));
    await f.job.run(boundary);
    expect(f.conversations()).toHaveLength(1);
    expect(f.api).not.toHaveBeenCalled();
    await f.job.run(new Date(boundary.getTime() + 60_000));
    expect(f.conversations()).toHaveLength(0);
    expect(f.messages).toHaveLength(0);
    expect(f.destroyed).toEqual(['stored', 'orphan']);
  });

  it('CHAT-55/56: partial provider failure keeps the row, retries, then sweeps a late signed upload exactly once', async () => {
    const f = fixture();
    const original = f.api.getMockImplementation()!;
    let fail = true;
    f.api.mockImplementation((url, options) => {
      if (fail && (options.body as URLSearchParams | undefined)?.get('asset_id') === 'orphan') {
        fail = false;
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return original(url, options);
    });
    await f.job.run(now);
    expect(f.conversations()).toHaveLength(1);
    await f.job.run(now);
    expect(f.conversations()).toHaveLength(0);
    const calls = f.api.mock.calls.length;
    await f.job.run(now);
    expect(f.api).toHaveBeenCalledTimes(calls);
    f.tagged.add('late');
    await f.job.run(new Date(now.getTime() + 2 * day));
    expect(f.tagged.size).toBe(0);
    expect(f.settings.size).toBe(0);
    expect(f.destroyed.at(-1)).toBe('late');
  });

  it('CHAT-56: a thread that never issued a photo signature can expire with Cloudinary unconfigured', async () => {
    const f = fixture();
    f.settings.set('chat-no-upload:10', { value: true, updatedAt: now });
    f.messages[0].imageAssetId = '';
    vi.stubEnv('CLOUDINARY_URL', '');
    await f.job.run(now);
    expect(f.conversations()).toHaveLength(0);
    expect(f.settings.size).toBe(0);
    expect(f.api).not.toHaveBeenCalled();
  });

  it('CHAT-55/56: page two must succeed before deleting any assets from either page', async () => {
    const f = fixture();
    const original = f.api.getMockImplementation()!;
    let fail = true;
    f.api.mockImplementation((url, options) => {
      if (options.method === 'POST') return original(url, options);
      if (!new URL(url).searchParams.has('next_cursor')) {
        return Promise.resolve(Response.json({ resources: [], next_cursor: 'next' }));
      }
      expect(new URL(url).searchParams.get('next_cursor')).toBe('next');
      if (fail) return Promise.resolve(new Response(null, { status: 503 }));
      return original(url, options);
    });
    await f.job.run(now);
    expect(f.destroyed).toEqual([]);
    expect(f.conversations()).toHaveLength(1);
    fail = false;
    await f.job.run(now);
    expect(f.destroyed).toEqual(['stored', 'orphan']);
    expect(f.conversations()).toHaveLength(0);
  });

  it('CHAT-50/59: HOLD and overlapping ACTIVE preserve A, transfer erases A and preserves each hourly quota', async () => {
    const f = fixture(ago(15 * 60_000));
    f.contracts.push(lease(2, 'HOLD', now));
    await f.job.run(now);
    f.contracts[1] = lease(2, 'ACTIVE', ago(day));
    await f.job.run(now);
    expect(f.api).not.toHaveBeenCalled();
    f.contracts[0] = lease(1, 'ENDED', ago(130 * day), now);
    for (let i = 1; i < 60; i++) f.messages.push({ ...f.messages[0] });
    f.messages.push({ ...f.messages[0], senderId: 3 });
    await f.job.run(now);
    expect(f.messages).toHaveLength(0);
    expect(await recentChatSends(f.tx, 7, ago(3_600_000))).toBe(60);
    expect(await recentChatSends(f.tx, 3, ago(3_600_000))).toBe(1);
    expect(await recentChatSends(f.tx, 7, ago(15 * 60_000))).toBe(0);
  });
});
