import type { Prisma } from '@prisma/client';
import { NOTICE_WINDOW_MS, recentExchanges, recentNotices } from './team-bot-context.js';
import { isGroupBotCommand } from './team-mentions.js';

const NOW = new Date('2026-12-08T02:00:00Z');
const GROUP = 100;
const SENDER = 2;
interface Row {
  id: number; threadId: number; senderId: number | null; kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL';
  proposalState?: 'CONFIRMED'; body: string | null; payload: Prisma.JsonValue; createdAt: Date;
}
function matches(row: unknown, where: unknown): boolean {
  if (where instanceof Date) return row instanceof Date && row.getTime() === where.getTime();
  if (where === null || typeof where !== 'object') return row === where;
  return Object.entries(where).every(([key, value]) => {
    if (key === 'in') return (value as unknown[]).includes(row);
    if (key === 'lt') return typeof row === 'number' && typeof value === 'number' && row < value;
    if (key === 'gt') return typeof row === 'number' && typeof value === 'number' && row > value;
    if (key === 'gte') return row instanceof Date && value instanceof Date && row >= value;
    return matches((row as Record<string, unknown> | null)?.[key], value);
  });
}
function fixture() {
  const rows: Row[] = [];
  function add(overrides: Partial<Row> = {}) {
    const row: Row = { id: rows.length + 1, threadId: GROUP, senderId: SENDER, kind: 'TEXT',
      body: '@bot việc của tôi', payload: null, createdAt: NOW, ...overrides };
    rows.push(row); return row;
  }
  const reply = (command: Row, body: string, overrides: Partial<Row> = {}) => add({
    senderId: null, kind: 'BOT', body, payload: { replyTo: command.id }, ...overrides,
  });
  const db = { teamMessage: { findMany: vi.fn(async ({ where, orderBy, take, select }: {
    where: unknown; orderBy: { id: 'asc' | 'desc' }; take?: number; select: Record<string, boolean>;
  }) => rows.filter(row => matches(row, where)).sort((a, b) => orderBy.id === 'asc' ? a.id - b.id : b.id - a.id)
    .slice(0, take).map(row => Object.fromEntries(Object.entries(row).filter(([key]) => select[key])))) } };
  const tx = db as unknown as Prisma.TransactionClient;
  const read = (beforeId = rows.length + 1, isCommand = isGroupBotCommand) =>
    recentExchanges(tx, { threadId: GROUP, senderId: SENDER, beforeId, now: NOW, isCommand });
  return { db, tx, add, reply, read };
}

describe('BE-TEAM-13 recent exchanges', () => {
  it('TEAM-08/21: a tag addressed to a human called Bot Rooms is outside the assistant conversation', async () => {
    const f = fixture();
    const person = f.add({ body: '@Bot Rooms ơi', payload: { type: 'mentions', mentions: [{ userId: 3, start: 0, end: 10 }] } });
    f.reply(person, 'Nội dung trao đổi với người');
    const bot = f.add({ body: '@bot chào cả nhóm' }); f.reply(bot, 'Chào cả nhóm');
    expect(await f.read()).toEqual([{ role: 'user', content: '@bot chào cả nhóm' }, { role: 'assistant', content: 'Chào cả nhóm' }]);
  });
  it('TEAM-08: follows the sender\'s own last exchanges in chronological order and joins all linked replies', async () => {
    const f = fixture();
    const first = f.add({ body: '@bot giao việc sửa vòi' });
    f.reply(first, 'Giao cho ai?');
    const second = f.add({ body: '@bot anh Huy' });
    f.reply(second, 'Thẻ giao việc cho anh Huy', { kind: 'TASK_PROPOSAL', proposalState: 'CONFIRMED' });
    f.reply(second, 'Thêm một chi tiết của thẻ');
    const current = f.add({ body: '@bot xác nhận ở đâu?' });
    expect(await f.read(current.id)).toEqual([
      { role: 'user', content: '@bot giao việc sửa vòi' }, { role: 'assistant', content: 'Giao cho ai?' },
      { role: 'user', content: '@bot anh Huy' }, { role: 'assistant', content: 'Thẻ giao việc cho anh Huy\nTrạng thái thẻ: CONFIRMED\nThêm một chi tiết của thẻ' },
    ]);
    expect(f.db.teamMessage.findMany.mock.calls[0][0]).toEqual({
      where: { threadId: GROUP, senderId: SENDER, kind: 'TEXT', id: { lt: current.id }, createdAt: { gte: new Date('2026-12-07T14:00:00Z') } },
      orderBy: { id: 'desc' }, take: 50, select: { id: true, body: true, payload: true },
    });
    expect(f.db.teamMessage.findMany.mock.calls[1][0]).toEqual({
      where: { threadId: GROUP, senderId: null, kind: { in: ['BOT', 'TASK_PROPOSAL'] }, id: { gt: first.id } },
      orderBy: { id: 'asc' }, select: { body: true, payload: true, proposalState: true },
    });
  });

  it('TEAM-08/15: context keeps the latest 20 exchanges', async () => {
    const f = fixture();
    for (let i = 0; i < 21; i++) {
      const row = f.add({ body: `@bot lượt ${i}` });
      f.reply(row, `Trả lời ${i}`);
    }
    const context = await f.read();
    expect(context).toHaveLength(40);
    expect(context[0]).toEqual({ role: 'user', content: '@bot lượt 1' });
    expect(context.at(-1)).toEqual({ role: 'assistant', content: 'Trả lời 20' });
    expect(JSON.stringify(context)).not.toContain('@bot lượt 0');
  });

  it('TEAM-08: includes the 12-hour boundary and excludes an older command even with a new reply', async () => {
    const f = fixture();
    const old = f.add({ body: '@bot quá 12 giờ', createdAt: new Date('2026-12-07T13:59:59.999Z') });
    f.reply(old, 'Câu trả lời mới cho lệnh đã quá cũ');
    const row = f.add({ createdAt: new Date('2026-12-07T14:00:00Z') });
    f.reply(row, 'Vẫn trong cửa sổ');
    expect(await f.read()).toEqual([{ role: 'user', content: row.body }, { role: 'assistant', content: 'Vẫn trong cửa sổ' }]);
  });

  it('TEAM-08: excludes other members, other threads, ordinary text and commands with no reply', async () => {
    const f = fixture();
    const foreign = f.add({ senderId: 3, body: '@bot riêng người khác' }); f.reply(foreign, 'Trả lời người khác');
    const privateCommand = f.add({ threadId: 101, body: '@bot riêng thread khác' });
    f.reply(privateCommand, 'Trả lời thread khác', { threadId: 101 });
    const ordinary = f.add({ body: 'Cả nhóm ơi' }); f.reply(ordinary, 'Không phải lệnh');
    f.add({ body: '@bot chưa trả lời' });
    f.add({ body: null });
    const own = f.add({ body: '@bot của tôi' });
    f.reply(own, 'Câu trả lời hợp lệ');
    f.reply(own, 'Tin người mạo danh bot', { senderId: 3 });
    f.reply(own, 'Câu trả lời sai thread', { threadId: 101 });
    const current = f.add({ body: '@bot hiện tại' }); f.reply(current, 'Không lấy lượt hiện tại');
    expect(await f.read(current.id)).toEqual([
      { role: 'user', content: '@bot của tôi' }, { role: 'assistant', content: 'Câu trả lời hợp lệ' },
    ]);
  });

  it('TEAM-08: ignores malformed replyTo values and replies without text', async () => {
    const f = fixture();
    const row = f.add();
    for (const payload of [null, [], 'payload', 7, { replyTo: String(row.id) }, { replyTo: row.id + 0.5 }, { replyTo: 999 }]) {
      f.reply(row, 'Không ghép được', { payload });
    }
    f.reply(row, '', { body: null });
    expect(await f.read()).toEqual([]);
    f.reply(row, 'Đúng liên kết');
    expect(await f.read()).toEqual([{ role: 'user', content: row.body }, { role: 'assistant', content: 'Đúng liên kết' }]);
  });

  it('TEAM-08: ordinary messages cannot crowd out a recent bot exchange', async () => {
    const f = fixture();
    const row = f.add(); f.reply(row, 'Vẫn trong 12 giờ');
    for (let i = 0; i < 50; i++) f.add({ body: `Tin thường ${i}` });
    expect(await f.read()).toEqual([{ role: 'user', content: row.body }, { role: 'assistant', content: 'Vẫn trong 12 giờ' }]);
    expect(f.db.teamMessage.findMany).toHaveBeenCalledTimes(3);
  });

  it('TEAM-15: accepts the caller\'s command predicate for private text exchanges', async () => {
    const f = fixture();
    const row = f.add({ body: 'Tôi muốn xem hướng dẫn' }); f.reply(row, 'Hướng dẫn của bạn');
    expect(await f.read(undefined, () => true)).toEqual([
      { role: 'user', content: row.body }, { role: 'assistant', content: 'Hướng dẫn của bạn' },
    ]);
  });
});

describe('TEAM-08 recent bot notices', () => {
  const notice = (f: ReturnType<typeof fixture>, body: string, overrides: Partial<Row> = {}) =>
    f.add({ senderId: null, kind: 'BOT', body, payload: { type: 'public_inquiry', inquiryId: 11 }, ...overrides });
  const read = (f: ReturnType<typeof fixture>, beforeId: number) =>
    recentNotices(f.tx, { threadId: GROUP, beforeId, now: NOW });

  it('TEAM-08: gives the three newest notices oldest-first with the phone masked', async () => {
    const f = fixture();
    for (const id of [8, 9, 10, 11]) notice(f, `Đăng ký xem phòng nhanh #${id}\nKhách: Văn Nhật Minh · 0932214800`);
    const current = f.add();
    expect(await read(f, current.id)).toEqual([9, 10, 11].map(id =>
      `Đăng ký xem phòng nhanh #${id}\nKhách: Văn Nhật Minh · ***`));
  });

  it('TEAM-08: skips plain bot replies, people\'s messages, other threads and notices older than 30 minutes', async () => {
    const f = fixture();
    notice(f, 'Thông báo khác thread', { threadId: 101 });
    notice(f, 'Thông báo quá cũ', { createdAt: new Date(NOW.getTime() - NOTICE_WINDOW_MS - 1000) });
    notice(f, 'Câu trả lời thường của bot', { payload: { replyTo: 1 } });
    notice(f, 'Tin của người', { senderId: SENDER, kind: 'TEXT' });
    const kept = notice(f, 'Lịch hẹn mới\nKhách: quynh · 0384874239', { payload: { type: 'viewing_notice', viewingId: 41 } });
    const current = f.add();
    expect(await read(f, current.id)).toEqual(['Lịch hẹn mới\nKhách: quynh · ***']);
    expect(await read(f, kept.id)).toEqual([]);
  });
});
