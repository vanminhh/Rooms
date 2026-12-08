import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { formatDateOnly, todayHanoi } from '../../common/date/today.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { assertTeamMember, TEAM_MEMBER_WHERE, type TeamMember } from './team-membership.js';

const logger = new Logger('TeamBotTools');
const LOOKUP_FAILED = 'Không tìm được dữ liệu việc. Vui lòng thử lại hoặc xem trang Việc.';
const OUT_OF_SCOPE = 'Không có dữ liệu trong phạm vi của người gửi.';
const buildingSelect = { id: true, code: true, name: true, district: true } as const;
const memberSelect = { id: true, fullName: true, role: true } as const;
const textSchema = {
  type: 'object', properties: { text: { type: 'string', maxLength: 200 } }, required: ['text'], additionalProperties: false,
} as const;

async function guarded(run: () => Promise<unknown>): Promise<string> {
  try { return JSON.stringify(await run()); }
  catch (error) {
    if (error instanceof ForbiddenException || error instanceof NotFoundException) return OUT_OF_SCOPE;
    logger.warn(`team tool failed: ${error instanceof Error ? error.name : 'unknown'}`);
    return LOOKUP_FAILED;
  }
}

class InvalidLookup extends Error {}
function lookupText(value: unknown): string {
  if (typeof value !== 'string' || value.length > 200 || value.includes(String.fromCharCode(0))) throw new InvalidLookup();
  return value.trim();
}

type Building = { id: number; code: string; name: string; district: string };
type Candidate = { userId: number; name: string; role: TeamMember['role']; buildings: Building[] };

export function teamBotTools(db: PrismaService, member: TeamMember) {
  return [
    betaTool({
      name: 'find_assignee', description: 'Tìm thành viên đang hoạt động theo tên, mã tòa, tên tòa hoặc quận. Chỉ trả id, tên, vai trò và các tòa phụ trách; nhiều kết quả thì hỏi lại.',
      inputSchema: textSchema,
      run: input => guarded(async () => {
        const text = lookupText(input.text);
        return db.$transaction(async tx => {
          await assertTeamMember(tx, member.id);
          const named = await tx.user.findMany({
            where: { ...TEAM_MEMBER_WHERE, fullName: { contains: text, mode: 'insensitive' } },
            select: memberSelect, take: 10, orderBy: { id: 'asc' },
          });
          const matched = await tx.building.findMany({
            where: { isActive: true, OR: [
              { code: { contains: text, mode: 'insensitive' } },
              { name: { contains: text, mode: 'insensitive' } },
              { district: { contains: text, mode: 'insensitive' } },
            ] },
            select: { ...buildingSelect, manager: { select: { ...memberSelect, isActive: true } } },
            orderBy: { id: 'asc' },
          });
          const boss = matched.some(b => !b.manager?.isActive || b.manager.role !== 'MANAGER')
            ? await tx.user.findFirst({ where: { role: 'BOSS', isActive: true }, select: memberSelect }) : null;
          const candidates = new Map<number, Candidate>();
          const add = (user: Pick<TeamMember, 'id' | 'fullName' | 'role'>) => {
            if (!candidates.has(user.id)) candidates.set(user.id, { userId: user.id, name: user.fullName, role: user.role, buildings: [] });
          };
          named.forEach(add);
          for (const building of matched) {
            const responsible = building.manager?.isActive && building.manager.role === 'MANAGER' ? building.manager : boss;
            if (responsible) add(responsible);
          }
          const result = [...candidates.values()].slice(0, 10);
          if (result.length === 0) return result;
          const managerIds = result.filter(c => c.role === 'MANAGER').map(c => c.userId);
          const withBoss = result.some(c => c.role === 'BOSS');
          const buildings = await tx.building.findMany({
            where: { isActive: true, OR: [
              { managerId: { in: managerIds } },
              ...(withBoss ? [{ managerId: null }, { manager: { isActive: false } }] : []),
            ] },
            select: { ...buildingSelect, managerId: true, manager: { select: { isActive: true } } }, orderBy: { id: 'asc' },
          });
          for (const building of buildings) {
            const owner = building.manager?.isActive ? result.find(c => c.userId === building.managerId) : result.find(c => c.role === 'BOSS');
            if (owner) owner.buildings.push({ id: building.id, code: building.code, name: building.name, district: building.district });
          }
          return result;
        }, { isolationLevel: 'RepeatableRead' });
      }),
    }),
    betaTool({
      name: 'find_task', description: 'Tìm task đang mở theo tên việc, rỗng để lấy mọi task. Quản lý chỉ thấy việc của mình, Boss thấy mọi việc. Tối đa 20 kết quả; cần hỏi lại nếu chưa xác định một việc.',
      inputSchema: textSchema,
      run: input => guarded(async () => {
        const text = lookupText(input.text);
        return db.$transaction(async tx => {
          const current = await assertTeamMember(tx, member.id);
          const today = todayHanoi();
          const tasks = await tx.task.findMany({
            where: { isActive: true, assigneeId: current.role === 'MANAGER' ? current.id : undefined,
              ...(text ? { title: { contains: text, mode: 'insensitive' as const } } : {}),
              OR: [{ repeat: 'NONE', doneAt: null }, { repeat: 'DAILY', OR: [{ dueDate: null }, { dueDate: { gte: today } }] }],
            },
            select: { id: true, title: true, repeat: true, dueDate: true, assignee: { select: { fullName: true } }, building: { select: { code: true } } },
            take: 20, orderBy: { id: 'asc' },
          });
          return tasks.map(task => ({ id: task.id, title: task.title, assigneeName: task.assignee.fullName,
            buildingCode: task.building?.code ?? null, repeat: task.repeat, dueDate: task.dueDate === null ? null : formatDateOnly(task.dueDate) }));
        }, { isolationLevel: 'RepeatableRead' });
      }),
    }),
  ];
}
