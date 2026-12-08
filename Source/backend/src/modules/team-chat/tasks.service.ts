import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { formatDateOnly, hanoiMidnight, parseDateOnly, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import type { CreateTaskDto, TaskGroup, TasksQuery } from './dto/tasks.dto.js';
import { TeamBotService } from './team-bot.service.js';
import { assertTeamMember, TEAM_MEMBER_WHERE, type TeamMember } from './team-membership.js';

const taskInclude = (today: Date) => ({
  assignee: { select: { fullName: true, isActive: true } },
  building: { select: { code: true } },
  completions: { where: { onDate: today } },
}) satisfies Prisma.TaskInclude;
type TaskRecord = Prisma.TaskGetPayload<{ include: ReturnType<typeof taskInclude> }>;

export interface TaskView {
  id: number;
  title: string;
  assigneeId: number;
  assigneeName: string;
  buildingId: number | null;
  buildingCode: string | null;
  repeat: 'NONE' | 'DAILY';
  dueDate: string | null;
  doneAt: string | null;
  doneToday: boolean;
  isActive: boolean;
  overdue: boolean;
  group: TaskGroup;
  canDone: boolean;
  canEdit: boolean;
}

function taskView(row: TaskRecord, member: TeamMember, today: Date): TaskView {
  const group: TaskGroup = row.repeat === 'DAILY' || row.doneAt !== null || row.dueDate === null || row.dueDate.getTime() === today.getTime()
    ? 'today' : row.dueDate < today ? 'overdue' : 'upcoming';
  return {
    id: row.id, title: row.title, assigneeId: row.assigneeId,
    assigneeName: row.assignee.fullName + (row.assignee.isActive ? '' : ' (tài khoản đã khóa)'),
    buildingId: row.buildingId, buildingCode: row.building?.code ?? null,
    repeat: row.repeat, dueDate: row.dueDate === null ? null : formatDateOnly(row.dueDate),
    doneAt: row.doneAt?.toISOString() ?? null,
    doneToday: row.repeat === 'DAILY' ? row.completions.length > 0 : row.doneAt !== null,
    isActive: row.isActive, overdue: group === 'overdue', group,
    canDone: member.role === 'BOSS' || row.assigneeId === member.id,
    canEdit: member.role === 'BOSS' || row.createdById === member.id,
  };
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(private readonly prisma: PrismaService, private readonly bot: TeamBotService) {}

  async create(actor: AuthUser, dto: CreateTaskDto): Promise<{ task: TaskView }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      // TEAM-12: mapping writers lock exclusively before building/user rows; keep the same order.
      await lockViewingMapping(tx);
      const member = await assertTeamMember(tx, actor.id);
      if (member.role === 'MANAGER' && dto.assigneeId !== member.id) throw new ForbiddenException(ErrorCode.FORBIDDEN);

      await tx.$queryRaw`SELECT id FROM users WHERE id = ${dto.assigneeId} FOR SHARE`;
      const assignee = await tx.user.findFirst({
        where: { id: dto.assigneeId, ...TEAM_MEMBER_WHERE }, select: { id: true, role: true },
      });
      if (!assignee) throw new ForbiddenException(ErrorCode.FORBIDDEN);

      const today = todayHanoi();
      const dueDate = dto.dueDate === undefined ? null : parseDateOnly(dto.dueDate);
      if (dto.dueDate !== undefined && (dueDate === null || dueDate < today)) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { dueDate: 'Hạn phải từ hôm nay trở đi' } });
      }
      if (dto.buildingId !== undefined) {
        const building = await tx.building.findFirst({
          where: { id: dto.buildingId, isActive: true }, select: { managerId: true },
        });
        if (!building || (assignee.role === 'MANAGER' && building.managerId !== assignee.id)) {
          throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { buildingId: 'Tòa không hợp lệ cho người nhận việc' } });
        }
      }
      const task = await tx.task.create({
        data: { assigneeId: dto.assigneeId, buildingId: dto.buildingId, title: dto.title,
          repeat: dto.repeat, dueDate, createdById: member.id },
        include: taskInclude(today),
      });
      return { task, member, today };
    });
    // TEAM-13/17, A-48: one post after commit, no task content in logs or audit rows.
    try { await this.bot.postToGroup(`${member.fullName} đã giao: ${task.title}`); }
    catch { this.logger.warn(`TEAM-13: group line failed for task ${task.id}`); }
    return { task: taskView(task, member, today) };
  }

  list(actor: AuthUser, query: TasksQuery): Promise<{ tasks: TaskView[] }> {
    return this.prisma.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const today = todayHanoi();
      const where: Prisma.TaskWhereInput = {
        isActive: true,
        assigneeId: member.role === 'MANAGER' ? member.id : query.assigneeId,
        OR: [
          { repeat: 'DAILY', OR: [{ dueDate: null }, { dueDate: { gte: today } }] },
          { repeat: 'NONE', OR: [{ doneAt: null }, { doneAt: { gte: hanoiMidnight(today) } }] },
        ],
      };
      const rows = await tx.task.findMany({ where, include: taskInclude(today), orderBy: { id: 'asc' } });
      const tasks = rows.map(row => taskView(row, member, today));
      return { tasks: query.view === undefined ? tasks : tasks.filter(task => task.group === query.view) };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
