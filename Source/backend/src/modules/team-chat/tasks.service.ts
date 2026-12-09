import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { formatDateOnly, hanoiMidnight, parseDateOnly, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import type { CreateTaskDto, TaskGroup, TasksQuery, UpdateTaskDto } from './dto/tasks.dto.js';
import { TeamBotService } from './team-bot.service.js';
import { assertTeamMember, TEAM_MEMBER_WHERE, type TeamMember } from './team-membership.js';

const taskInclude = (today: Date) => ({
  assignee: { select: { fullName: true, isActive: true, role: true } },
  building: { select: { code: true } },
  publicInquiry: { select: { id: true, recipientId: true } },
  completions: { where: { onDate: today } },
}) satisfies Prisma.TaskInclude;
type TaskRecord = Prisma.TaskGetPayload<{ include: ReturnType<typeof taskInclude> }>;
export type TaskOrigin = 'PAGE' | 'BOT';
type TaskActor = Pick<AuthUser, 'id'>;
type TaskPermission = 'EDIT' | 'DONE';

export interface TaskView {
  publicInquiryId?: number;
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
    ...(row.publicInquiry && (member.role === 'BOSS' || row.publicInquiry.recipientId === member.id)
      ? { publicInquiryId: row.publicInquiry.id } : {}),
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

  async create(actor: TaskActor, dto: CreateTaskDto): Promise<{ task: TaskView }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      const { member, today, data } = await this.checkCreate(tx, actor, dto);
      const task = await tx.task.create({ data, include: taskInclude(today) });
      return { task, member, today };
    });
    await this.postLine(member, 'giao', task.title, task.id);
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

  async update(actor: TaskActor, id: number, dto: UpdateTaskDto): Promise<{ task: TaskView }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      const { member, today, data } = await this.checkChange(tx, actor, id, dto);
      const changed = await tx.task.updateMany({ where: { id, isActive: true }, data });
      if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const task = (await tx.task.findUnique({ where: { id }, include: taskInclude(today) }))!;
      return { task, member, today };
    });
    await this.postLine(member, 'sửa', task.title, task.id);
    return { task: taskView(task, member, today) };
  }

  async stop(actor: TaskActor, id: number): Promise<{ task: TaskView }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      const { member, today, data } = await this.checkChange(tx, actor, id, {}, true);
      const changed = await tx.task.updateMany({ where: { id, isActive: true }, data });
      if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const task = (await tx.task.findUnique({ where: { id }, include: taskInclude(today) }))!;
      return { task, member, today };
    });
    await this.postLine(member, 'dừng', task.title, task.id);
    return { task: taskView(task, member, today) };
  }

  async markDone(actor: TaskActor, id: number, origin: TaskOrigin = 'PAGE',
    beforeWrite?: (tx: Prisma.TransactionClient) => Promise<void>): Promise<{ task: TaskView; onDate?: string | null }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      const { member, task: current, today } = await this.lockVisibleTaskFor(tx, actor, id, 'DONE');
      await beforeWrite?.(tx);
      if (current.repeat === 'DAILY') {
        if (current.dueDate !== null && current.dueDate < today) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        try { await tx.taskCompletion.create({ data: { taskId: id, onDate: today } }); }
        catch (error) {
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
            throw new ConflictException(ErrorCode.CONFLICT_STATE);
          }
          throw error;
        }
      } else {
        const changed = await tx.task.updateMany({ where: { id, doneAt: null, isActive: true }, data: { doneAt: new Date() } });
        if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }
      const task = (await tx.task.findUnique({ where: { id }, include: taskInclude(today) }))!;
      return { task, member, today };
    });
    if (origin === 'PAGE') await this.postLine(member, 'xong', task.title, task.id);
    return { task: taskView(task, member, today), ...(origin === 'BOT' ? { onDate: task.repeat === 'DAILY' ? formatDateOnly(today) : null } : {}) };
  }

  async markUndone(actor: TaskActor, id: number, origin: TaskOrigin = 'PAGE'): Promise<{ task: TaskView }> {
    const { task, member, today } = await this.prisma.$transaction(async tx => {
      const { member, task: current, today } = await this.lockVisibleTaskFor(tx, actor, id, 'DONE');
      const changed = current.repeat === 'DAILY'
        ? await tx.taskCompletion.deleteMany({ where: { taskId: id, onDate: today } })
        : await tx.task.updateMany({ where: { id, doneAt: { gte: hanoiMidnight(today) } }, data: { doneAt: null } });
      if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const task = (await tx.task.findUnique({ where: { id }, include: taskInclude(today) }))!;
      return { task, member, today };
    });
    if (origin === 'PAGE') await this.postLine(member, 'hoàn tác', task.title, task.id);
    return { task: taskView(task, member, today) };
  }

  // TEAM-09/11/12: REST creation and bot proposals validate under the same mapping/assignee locks.
  async checkCreate(tx: Prisma.TransactionClient, actor: TaskActor, dto: CreateTaskDto) {
    await lockViewingMapping(tx);
    const member = await assertTeamMember(tx, actor.id);
    if (member.role === 'MANAGER' && dto.assigneeId !== member.id) throw new ForbiddenException(ErrorCode.FORBIDDEN);
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${dto.assigneeId} FOR SHARE`;
    const assignee = await tx.user.findFirst({
      where: { id: dto.assigneeId, ...TEAM_MEMBER_WHERE }, select: { id: true, role: true, fullName: true },
    });
    if (!assignee) throw new ForbiddenException(ErrorCode.FORBIDDEN);
    const today = todayHanoi();
    const dueDate = dto.dueDate === undefined ? null : parseDateOnly(dto.dueDate);
    if (dto.dueDate !== undefined && (dueDate === null || dueDate < today)) {
      throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { dueDate: 'Hạn phải từ hôm nay trở đi' } });
    }
    const building = dto.buildingId === undefined ? null : await tx.building.findFirst({
      where: { id: dto.buildingId, isActive: true }, select: { managerId: true, code: true },
    });
    if (dto.buildingId !== undefined && (!building || (assignee.role === 'MANAGER' && building.managerId !== assignee.id))) {
      throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { buildingId: 'Tòa không hợp lệ cho người nhận việc' } });
    }
    const data: Prisma.TaskUncheckedCreateInput = { assigneeId: dto.assigneeId, buildingId: dto.buildingId,
      title: dto.title, repeat: dto.repeat, dueDate, createdById: member.id };
    return { member, assignee, building, today, dueDate, data };
  }

  // TEAM-09/13: a proposal checks the same patch/stop as REST, but never applies it.
  async checkChange(tx: Prisma.TransactionClient, actor: TaskActor, id: number, dto: UpdateTaskDto, stop = false) {
    const { member, task: current, today } = await this.lockVisibleTaskFor(tx, actor, id, 'EDIT');
    const data: Prisma.TaskUncheckedUpdateManyInput = {};
    if (stop) return { member, task: current, today, data: { isActive: false }, buildingCode: current.building?.code ?? null };
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.dueDate !== undefined) {
      const dueDate = dto.dueDate === null ? null : parseDateOnly(dto.dueDate);
      if (dto.dueDate !== null && (dueDate === null || dueDate < today)) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { dueDate: 'Hạn phải từ hôm nay trở đi' } });
      }
      data.dueDate = dueDate;
    }
    let buildingCode = current.building?.code ?? null;
    if (dto.buildingId !== undefined) {
      const building = dto.buildingId === null ? null : await tx.building.findFirst({
        where: { id: dto.buildingId, isActive: true }, select: { managerId: true, code: true },
      });
      if (dto.buildingId !== null && (!building || (current.assignee.role === 'MANAGER' && building.managerId !== current.assigneeId))) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { buildingId: 'Tòa không hợp lệ cho người nhận việc' } });
      }
      data.buildingId = dto.buildingId;
      buildingCode = building?.code ?? null;
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { title: 'Không có thay đổi nào' } });
    }
    return { member, task: current, today, data, buildingCode };
  }

  // TEAM-01/13: mapping lock → actor row → membership → task row, in that order for every change.
  async lockVisibleTaskFor(tx: Prisma.TransactionClient, actor: TaskActor, id: number, permission: TaskPermission) {
    await lockViewingMapping(tx);
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${actor.id} FOR SHARE`;
    const member = await assertTeamMember(tx, actor.id);
    await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${id} FOR UPDATE`;
    const today = todayHanoi();
    const task = await tx.task.findUnique({ where: { id }, include: taskInclude(today) });
    if (!task || (member.role !== 'BOSS' && task.assigneeId !== member.id && task.createdById !== member.id)) throw new NotFoundException();
    if (!task.isActive) throw new ConflictException(ErrorCode.CONFLICT_STATE);
    const permitted = member.role === 'BOSS' || (permission === 'EDIT' ? task.createdById === member.id : task.assigneeId === member.id);
    if (!permitted) throw new ForbiddenException(ErrorCode.FORBIDDEN);
    return { member, task, today };
  }

  private async postLine(member: TeamMember, verb: 'giao' | 'sửa' | 'dừng' | 'xong' | 'hoàn tác', title: string, taskId: number): Promise<void> {
    // TEAM-13/17, A-48: one post after commit, no task content in logs or audit rows.
    try { await this.bot.postToGroup(`${member.fullName} đã ${verb}: ${title}`); }
    catch { this.logger.warn(`TEAM-13: group line failed for task ${taskId}`); }
  }
}
