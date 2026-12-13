import type { Prisma } from '@prisma/client';
import { CONTEXT_WINDOW_MS } from './team-bot-context.js';
import type { TeamMember } from './team-membership.js';

type MemoryCommand =
  | { kind: 'list' }
  | { kind: 'clear' }
  | { kind: 'save'; text: string; previous: boolean }
  | { kind: 'forget'; text: string }
  | { kind: 'edit'; number: number; text: string };

const MEMORY = '(?:bộ nhớ(?: dài hạn)?|memory)(?: (?:dùng )?chung)?';
const SAVE_PREFIX = new RegExp('^(?:(?:nhớ )?lưu (?:lại )?(?:(?:vào|trong) )?' + MEMORY + '|ghi nhớ|nhớ (?:giúp|giùm) (?:tôi|tui|mình))(?=$|[\\s,:])', 'iu');
const SAVE_SUFFIX = new RegExp('^lưu\\s+(.+?)\\s+vào ' + MEMORY + '$', 'isu');
const SAVE_LAST_CLAUSE = new RegExp('^(.+?)[,.;!\\n]\\s*(?:hãy |nhớ )?lưu (?:vào|trong) ' + MEMORY
  + '(?: (?:giúp|giùm|cho) (?:tôi|tui|mình))?$', 'isu');
const FORGET = new RegExp('^(?:(?:quên|xóa|xoá|bỏ)\\s+(.+?)\\s+(?:khỏi|trong) ' + MEMORY
  + '|quên\\s+((?:mục\\s+\\d+|biệt danh|tên (?:của )?(?:bạn|bot)|cách xưng hô|cách trả lời)(?: đó)?))$', 'isu');
const FORGET_ALL = new RegExp('^(?:quên|xóa|xoá) (?:(?:hết|tất cả|toàn bộ) )?' + MEMORY + '$', 'iu');
const LIST = new RegExp('^(?:(?:xem|liệt kê|cho (?:tôi|tui|mình) xem) ' + MEMORY + '(?: của (?:tôi|tui|mình))?|(?:bạn |bot )?(?:đang |đã )?(?:ghi )?nhớ (?:những )?gì(?: về (?:tôi|tui|mình))?|' + MEMORY + ' có gì)$', 'iu');
const REFERENT = /^(?:(?:cái |điều |chuyện |tin |thông tin |nội dung |câu )?(?:đó|này)|tin (?:vừa rồi|trước))$/iu;
const EMPTY = 'Bộ nhớ chung của bot đang trống.';
const ONLY_MANAGER = 'Chỉ quản lý được lưu ghi nhớ mới vào bộ nhớ chung.';
const ONLY_BOSS_EDIT = 'Chỉ Boss được sửa hoặc xóa ghi nhớ đã lưu.';
const ONLY_BOSS_NAME = 'Chỉ Boss được đổi tên bot nội bộ.';
const SPECIFY = 'Bạn muốn mình lưu điều gì? Hãy viết “Lưu vào memory” kèm nội dung cần nhớ.';
const NAME = 'Tên của bot';
export const BOT_NAME_TEXT = /^[^@\p{Cc}\p{Cf}\p{Zl}\p{Zp}]{1,40}$/u;
export const normalizeBotName = (name: string) => name.normalize('NFC').trim().replace(/ +/gu, ' ');
const ADDRESS = 'Cách xưng hô';
const STYLE = 'Cách trả lời';

function isQuestion(text: string): boolean {
  const end = text.trim().replace(/[.!]+$/u, '').replace(/\s+(?:ạ|nhỉ|vậy)$/iu, '');
  return /[?？]$/u.test(end) || /(?:^|\s)(?:gì|chưa|không|k|ko|hông|hả|à|chứ|sao|bao nhiêu|thế nào|ở đâu|lúc nào)$/iu.test(end);
}

// TEAM-20: recognize explicit commands in the current message only.
export function parseMemoryCommand(body: string): MemoryCommand | null {
  const raw = body.normalize('NFC').trim().replace(/^(?:(?:bạn|bot)\s+)?(?:hãy|vui lòng)\s+/iu, '')
    .replace(/^(?:bạn|bot)\s+(?=lưu (?:lại )?(?:vào|trong) |nhớ (?:giúp|giùm) )/iu, '');
  const input = raw.replace(/[\s.!?？]+$/u, '').replace(/\s+(?:đi|nhé|nha|ạ)$/iu, '').trim();
  if (LIST.test(input)) return { kind: 'list' };
  const literalPrefix = SAVE_PREFIX.exec(raw);
  if (literalPrefix) {
    const literal = /^\s*:\s*([\s\S]+)$/u.exec(raw.slice(literalPrefix[0].length));
    if (literal) return { kind: 'save', text: literal[1], previous: false };
  }
  if (isQuestion(raw)) return null;
  if (FORGET_ALL.test(input)) return { kind: 'clear' };
  const forget = FORGET.exec(input);
  if (forget) return { kind: 'forget', text: (forget[1] ?? forget[2]).trim() };
  const edit = /^(?:sửa|đổi|cập nhật)\s+mục\s+(\d+)\s+(?:thành|là)\s+(.+)$/isu.exec(input);
  if (edit) return { kind: 'edit', number: Number(edit[1]), text: edit[2] };
  const prefix = SAVE_PREFIX.exec(input);
  let content = prefix ? input.slice(prefix[0].length) : (SAVE_SUFFIX.exec(input) ?? SAVE_LAST_CLAUSE.exec(input))?.[1];
  if (content === undefined) return null;
  const delimited = /^[\s]*[:,]/u.test(content);
  content = content.replace(/^[\s,:]+/u, '').replace(/^(?:(?:giúp|giùm|cho) (?:tôi|tui|mình)(?=$|[\s,:])|rằng(?=\s))[\s,:]*/iu, '');
  if (!delimited && /^(?:là\s+(?:gì|kỹ năng|khả năng)|(?:có\s+)?nghĩa\s+là|như thế nào|để làm gì|có (?:phải|được) không)(?:\s|$)/iu.test(content)) return null;
  return { kind: 'save', text: content, previous: REFERENT.test(content) };
}

// Recognize the bot's name separately from ordinary shared notes.
function noteFrom(text: string): { label?: string; note: string } {
  const value = text.replace(/^(?:là|rằng)\s+/iu, '').replace(/^(?:từ (?:giờ|nay)(?: trở đi)?)[\s,:]+/iu, '').trim();
  const named = /^(?:(?:(?:tôi|tui|mình)\s+)?(?:đặt tên (?:cho )?|gọi )(?:bạn|bot|trợ lý)|(?:biệt danh|tên)(?: của)? (?:bạn|bot|trợ lý)|(?:bạn|bot|trợ lý) tên)(?:\s+là)?[\s:]+(.+)$/isu.exec(value);
  const address = /^(?:(?:hãy|cứ) )?gọi (?:tôi|tui|mình) (?:là )?(.+)$/isu.exec(value);
  const style = /^(?:(?:tôi|tui|mình) (?:muốn|thích) (?:bạn )?)?(?:hãy |luôn )?trả lời\s+(.+)$/isu.exec(value);
  const pref = named ? [NAME, named[1]] : address ? [ADDRESS, address[1]] : style ? [STYLE, style[1]] : null;
  if (!pref) return { note: text.trim() };
  return { label: pref[0], note: pref[0] + ': ' + pref[1].replace(/\s+(?:nhé|nha|ạ)[.!]?$/iu, '').trim() };
}

type Notes = Record<string, string>;

// TEAM-22: carry over only the Boss's existing nickname on the first shared configuration.
function legacyBotName(memory: Prisma.JsonValue | undefined): string | null {
  if (!memory || typeof memory !== 'object' || Array.isArray(memory)) return null;
  const prefix = NAME + ': ';
  const entry = Object.values(memory).find((value): value is string => typeof value === 'string' && value.startsWith(prefix));
  if (!entry) return null;
  const name = normalizeBotName(entry.slice(prefix.length));
  return BOT_NAME_TEXT.test(name) ? name : null;
}

function listNotes(notes: Notes): string {
  const lines = Object.entries(notes).map(([number, note]) => number + '. ' + note);
  return lines.length ? 'Bộ nhớ chung:\n' + lines.join('\n') : EMPTY;
}

// Reply with the entire listing, even when it takes several VARCHAR(2000) chat messages.
export function memoryReplyParts(reply: string): string[] {
  const chars = Array.from(reply);
  const parts: string[] = [];
  let start = 0;
  while (chars.length - start > 2000) {
    let end = start + 2000;
    while (end > start && chars[end] !== '\n') end--;
    if (end === start) end = start + 2000;
    parts.push(chars.slice(start, end).join(''));
    start = chars[end] === '\n' ? end + 1 : end;
  }
  if (start < chars.length) parts.push(chars.slice(start).join(''));
  return parts;
}

const MEMORY_KEY = 'team_bot_memory';
export type TeamBotMemory = { name: string | null; notes: Notes; nextId: number; afterId: number };

// TEAM-20: readers and writers use the same settings key, including before its first insert.
export async function readTeamMemory(tx: Prisma.TransactionClient, lock?: 'read' | 'write'): Promise<TeamBotMemory> {
  if (lock === 'write') {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('rooms.settings'), hashtext(${MEMORY_KEY}))`;
  } else if (lock === 'read') {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(hashtext('rooms.settings'), hashtext(${MEMORY_KEY}))`;
  }
  const setting = await tx.setting.findUnique({ where: { key: MEMORY_KEY }, select: { value: true } });
  if (setting) return setting.value as TeamBotMemory;
  const bossDm = await tx.teamThread.findFirst({
    where: { kind: 'BOT_DM', user: { role: 'BOSS', isActive: true } }, orderBy: { userId: 'asc' }, select: { botMemory: true },
  });
  return { name: legacyBotName(bossDm?.botMemory), notes: {}, nextId: 1, afterId: 0 };
}

// Same check for ordinary replies and tool writes. Keep the shared lock until the caller commits.
export async function isCurrentTeamMemory(tx: Prisma.TransactionClient, memory: Pick<TeamBotMemory, 'afterId' | 'name'>): Promise<boolean> {
  const current = await readTeamMemory(tx, 'read');
  return current.afterId === memory.afterId && current.name === memory.name;
}

function writeTeamMemory(tx: Prisma.TransactionClient, value: TeamBotMemory, updatedById: number) {
  return tx.setting.upsert({ where: { key: MEMORY_KEY }, create: { key: MEMORY_KEY, value, updatedById }, update: { value, updatedById } });
}

// Caller holds the write lock. Only replacing an existing name invalidates answers using that name.
export async function setTeamBotName(tx: Prisma.TransactionClient, state: TeamBotMemory, name: string | null, actorId: number) {
  if (state.name === name) return false;
  const last = state.name ? await tx.teamMessage.findFirst({
    where: { kind: 'TEXT' }, orderBy: { id: 'desc' }, select: { id: true },
  }) : null;
  await writeTeamMemory(tx, { ...state, name, afterId: Math.max(state.afterId, last?.id ?? 0) }, actorId);
  return true;
}

function findNote(notes: Notes, text: string): string | undefined {
  if (/^(?:mục\s+)?\d+$/iu.test(text)) return text.replace(/^mục\s+/iu, '');
  let key = text.toLowerCase();
  if (/^(?:cách xưng hô|cách trả lời)(?: đó)?$/u.test(key)) key = key.replace(/ đó$/u, '') + ':';
  const entries = Object.entries(notes);
  const exact = entries.find(([, note]) => note.toLowerCase() === key);
  if (exact) return exact[0];
  const matches = entries.filter(([, note]) => note.toLowerCase().includes(key));
  return matches.length === 1 ? matches[0][0] : undefined;
}

// The explicit command, permission decision, shared write and private receipt use one transaction.
export async function applyMemoryCommand(tx: Prisma.TransactionClient, state: TeamBotMemory, command: MemoryCommand,
  threadId: number, member: TeamMember, messageId: number): Promise<string | { reply: string; nameChanged: boolean }> {
  let notes = { ...state.notes };
  let nextId = state.nextId;
  if (command.kind === 'list') return listNotes(notes);
  if (command.kind !== 'save' && member.role !== 'BOSS') return ONLY_BOSS_EDIT;
  let invalidateContext = false;
  let reply: string;
  if (command.kind === 'clear') {
    notes = {};
    invalidateContext = true;
    reply = 'Mình đã xóa hết ghi nhớ chung.';
  } else if (command.kind === 'forget') {
    if (/^(?:biệt danh|tên (?:của )?(?:bot|bạn))(?: đó)?$/iu.test(command.text)) {
      return { reply: 'Bot đã dùng lại tên mặc định.', nameChanged: await setTeamBotName(tx, state, null, member.id) };
    }
    const number = findNote(notes, command.text);
    if (!number || !Object.hasOwn(notes, number)) return 'Bạn gõ “Xem bộ nhớ”, rồi chọn số mục cần quên, ví dụ “Xóa mục 1 khỏi bộ nhớ”.';
    delete notes[number];
    invalidateContext = true;
    reply = 'Mình đã quên mục đó.';
  } else {
    let text = command.text;
    if (command.kind === 'save' && (command.previous || !text)) {
      const previous = await tx.teamMessage.findFirst({
        where: { threadId, senderId: member.id, kind: 'TEXT', id: { gt: state.afterId, lt: messageId },
          createdAt: { gte: new Date(Date.now() - CONTEXT_WINDOW_MS) } },
        orderBy: { id: 'desc' }, select: { body: true, payload: true },
      });
      if (!previous?.body || previous.body.startsWith('@') || (previous.payload && typeof previous.payload === 'object' &&
        'botCommand' in previous.payload && previous.payload.botCommand === true) || parseMemoryCommand(previous.body) || isQuestion(previous.body)) return SPECIFY;
      if (!command.previous && !noteFrom(previous.body).label) return SPECIFY;
      text = previous.body;
    }
    if (!text) return SPECIFY;
    const parsed = noteFrom(text.normalize('NFC'));
    const label = parsed.label;
    if (label === NAME) {
      if (member.role !== 'BOSS') return ONLY_BOSS_NAME;
      if (command.kind === 'edit') return 'Để đổi tên bot, dùng nút “Đổi tên bot” trong khung chat riêng với bot.';
      const name = normalizeBotName(parsed.note.slice(NAME.length + 2));
      if (!BOT_NAME_TEXT.test(name)) return 'Chọn tên bot từ 1 đến 40 ký tự, không chứa @, xuống dòng hoặc ký tự điều khiển.';
      return { reply: 'Tên bot nội bộ là ' + name + '.', nameChanged: await setTeamBotName(tx, state, name, member.id) };
    }
    if (command.kind === 'save' && member.role !== 'MANAGER') return ONLY_MANAGER;
    const slot = label && Object.keys(notes).find(id => notes[id].startsWith(label + ': '));
    const number = command.kind === 'edit' ? String(command.number) : slot;
    if (command.kind === 'edit' && !Object.hasOwn(notes, command.number)) return 'Bạn gõ “Xem bộ nhớ” để chọn số mục cần sửa.';
    if (command.kind === 'edit' && slot && slot !== number) return 'Tùy chọn này đã có ở mục ' + slot + '. Bạn hãy sửa mục đó.';
    const oldLabel = number && [ADDRESS, STYLE].find(key => notes[number].startsWith(key + ': '));
    const note = !label && oldLabel ? oldLabel + ': ' + parsed.note : parsed.note;
    if (number ? notes[number] === note : Object.values(notes).some(item => item.toLowerCase() === note.toLowerCase())) return 'Mình đã nhớ điều này rồi.';
    if (number) {
      if (member.role !== 'BOSS') return ONLY_BOSS_EDIT;
      notes[number] = note;
      invalidateContext = true;
    } else {
      notes[nextId++] = note;
    }
    reply = number ? 'Mình đã cập nhật ghi nhớ chung.' : 'Mình đã lưu vào bộ nhớ chung.';
  }
  await writeTeamMemory(tx, { ...state, notes, nextId, afterId: invalidateContext ? Math.max(state.afterId, messageId) : state.afterId }, member.id);
  return reply;
}
