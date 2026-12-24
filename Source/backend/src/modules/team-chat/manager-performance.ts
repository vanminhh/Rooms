import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool.js';
import { ForbiddenException } from '@nestjs/common';
import { HANOI_OFFSET_MS, todayHanoi } from '../../common/date/today.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { guarded } from '../chatbot/staff-chat-tools.js';
import { reportRange } from '../reports/report-math.js';
import type { ReportsService } from '../reports/reports.service.js';
import { assertTeamMember, type TeamMember } from './team-membership.js';

const monthSchema = { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } as const;

// TEAM-24 / D-73: the only tool that sends manager names with figures to Claude. No phone, email, task title or tenant data.
export function managerPerformanceTool(db: PrismaService, member: TeamMember, reports: Pick<ReportsService, 'occupancy' | 'revenue'>): BetaRunnableTool {
  return betaTool({
    name: 'manager_performance',
    description: 'Boss only. Compare every active manager: buildings they manage now, occupancy, revenue, costs, outstanding and overdue debt (whole đồng), and their tasks. ' +
      'Call it directly for any question about which manager works well or badly, or who manages which building. Months as YYYY-MM; default the last 12 months. ' +
      'from/to applies to revenue, costs, doneInPeriod, doneLate and dailyTicks; every other figure is as of today. ' +
      'Building figures belong to the current manager even if someone else managed the building earlier. unassigned = buildings without an active manager (the Boss handles them).',
    inputSchema: { type: 'object', properties: { from: monthSchema, to: monthSchema }, additionalProperties: false },
    run: input => guarded(async () => {
      const range = reportRange(input.from, input.to);
      const today = todayHanoi();
      const { managers, buildings, tasks, ticks } = await db.$transaction(async tx => {
        if ((await assertTeamMember(tx, member.id)).role !== 'BOSS') throw new ForbiddenException();
        const managers = await tx.user.findMany({ where: { role: 'MANAGER', isActive: true }, select: { id: true, fullName: true }, orderBy: { id: 'asc' } });
        const assigneeId = { in: managers.map(m => m.id) };
        const buildings = await tx.building.findMany({ where: { isActive: true }, select: { id: true, code: true, managerId: true }, orderBy: { id: 'asc' } });
        const tasks = await tx.task.findMany({
          where: { assigneeId, OR: [{ isActive: true }, { doneAt: { gte: range.gte, lt: range.lt } }] },
          select: { assigneeId: true, repeat: true, dueDate: true, doneAt: true },
        });
        // onDate is a date-only column (UTC midnight), unlike the instants of the range.
        const onDate = { gte: new Date(+range.gte + HANOI_OFFSET_MS), lt: new Date(+range.lt + HANOI_OFFSET_MS) };
        const ticks = await tx.taskCompletion.findMany({ where: { onDate, task: { assigneeId } }, select: { task: { select: { assigneeId: true } } } });
        return { managers, buildings, tasks, ticks };
      }, { isolationLevel: 'RepeatableRead' });

      const ids = buildings.map(b => b.id);
      const occupancy = new Map((await reports.occupancy(ids, true)).comparison?.map(b => [b.buildingId, b]));
      const money = new Map((await reports.revenue(ids, true, range)).comparison?.map(b => [b.buildingId, b]));
      const figures = (owned: typeof buildings) => {
        const rows = owned.map(({ id, code }) => {
          const rooms = occupancy.get(id);
          const cash = money.get(id);
          return {
            code, name: rooms?.name ?? code, rooms: rooms?.rooms ?? 0, occupied: rooms?.occupied ?? 0, occupancyPercent: rooms?.percent ?? 0,
            revenue: cash?.months.reduce((n, m) => n + m.revenue, 0) ?? 0, costs: cash?.months.reduce((n, m) => n + m.costs, 0) ?? 0,
            outstanding: cash?.outstanding ?? 0, overdue: cash?.overdue ?? 0,
          };
        });
        const sum = (key: 'rooms' | 'occupied' | 'revenue' | 'costs' | 'outstanding' | 'overdue') => rows.reduce((n, row) => n + row[key], 0);
        const rooms = sum('rooms');
        const occupied = sum('occupied');
        return { total: { rooms, occupied, occupancyPercent: rooms ? Math.round(10000 * occupied / rooms) / 100 : null,
          revenue: sum('revenue'), costs: sum('costs'), outstanding: sum('outstanding'), overdue: sum('overdue') }, buildings: rows };
      };
      const managerIds = new Set(managers.map(m => m.id));
      return {
        from: range.months[0], to: range.months.at(-1),
        managers: managers.map(({ id, fullName }) => {
          const own = tasks.filter(t => t.assigneeId === id);
          const once = own.filter(t => t.repeat === 'NONE');
          const open = once.filter(t => t.doneAt === null);
          const done = once.filter(t => t.doneAt !== null && t.doneAt >= range.gte && t.doneAt < range.lt);
          return {
            name: fullName, ...figures(buildings.filter(b => b.managerId === id)),
            tasks: {
              open: open.length, openOverdue: open.filter(t => t.dueDate !== null && t.dueDate < today).length,
              doneInPeriod: done.length, doneLate: done.filter(t => t.dueDate !== null && todayHanoi(t.doneAt!) > t.dueDate).length,
              dailyRunning: own.filter(t => t.repeat === 'DAILY' && (t.dueDate === null || t.dueDate >= today)).length,
              dailyTicks: ticks.filter(t => t.task.assigneeId === id).length,
            },
          };
        }),
        unassigned: figures(buildings.filter(b => b.managerId === null || !managerIds.has(b.managerId))),
      };
    }),
  });
}
