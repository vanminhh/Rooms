import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { OUT_OF_SCOPE_TEXT, STAFF_LOOKUP_FAILED_TEXT } from '../chatbot/staff-chat-tools.js';
import type { ReportsService } from '../reports/reports.service.js';
import { managerPerformanceTool } from './manager-performance.js';

// Unit under test: managerPerformanceTool. Prisma and the report service (own RPT tests) are stubbed edges.
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const task = (assigneeId: number, repeat: 'NONE' | 'DAILY', dueDate: string | null, doneAt: string | null) =>
  ({ assigneeId, repeat, dueDate: dueDate && day(dueDate), doneAt: doneAt && new Date(doneAt) });

function setup(role: 'BOSS' | 'MANAGER' = 'BOSS') {
  const db = {
    user: {
      findFirst: vi.fn(async () => ({ id: 1, role, fullName: 'Boss' })),
      findMany: vi.fn(async (_args: unknown) => [{ id: 2, fullName: 'Lan' }, { id: 3, fullName: 'Toản' }]),
    },
    building: { findMany: vi.fn(async (_args: unknown) => [
      { id: 10, code: 'CG01', managerId: 2 }, { id: 11, code: 'DD01', managerId: 2 },
      { id: 12, code: 'HD01', managerId: null }, { id: 13, code: 'TX01', managerId: 99 }, // 99 = locked manager
    ]) },
    task: { findMany: vi.fn(async (_args: unknown) => [
      task(2, 'NONE', '2026-12-24', null), // overdue
      task(2, 'NONE', '2026-12-25', null), // due today: open, not overdue
      task(2, 'NONE', '2026-12-10', '2026-12-10T16:59:00Z'), // 23:59 in Hà Nội on the due day: on time
      task(2, 'NONE', '2026-12-10', '2026-12-10T17:00:00Z'), // 00:00 the next day in Hà Nội: late
      task(2, 'NONE', null, '2026-10-01T03:00:00Z'), // done before the period
      task(2, 'DAILY', null, null), task(2, 'DAILY', '2026-12-24', null), // running, ended
    ]) },
    taskCompletion: { findMany: vi.fn(async (_args: unknown) => [{ task: { assigneeId: 2 } }, { task: { assigneeId: 2 } }]) },
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(db)),
  };
  const rooms = (buildingId: number, name: string, occupied: number, total: number, percent: number) =>
    ({ buildingId, name, occupied, vacant: total - occupied, rooms: total, percent });
  const cash = (buildingId: number, revenue: number[], outstanding: number, overdue: number) =>
    ({ buildingId, name: '', months: revenue.map(r => ({ month: '', revenue: r, costs: 100, profit: r - 100 })), outstanding, overdue, depositsHeld: 0 });
  const reports = {
    occupancy: vi.fn(async () => ({ comparison: [rooms(10, 'Cầu Giấy', 16, 20, 80), rooms(11, 'Đống Đa', 1, 10, 10), rooms(12, 'Hà Đông', 0, 3, 0), rooms(13, 'Thanh Xuân', 0, 5, 0)] })),
    revenue: vi.fn(async () => ({ comparison: [cash(10, [1000, 2000], 500, 200), cash(11, [300, 0], 50, 0), cash(12, [0, 0], 0, 0), cash(13, [0, 0], 0, 0)] })),
  };
  const tool = managerPerformanceTool(db as unknown as PrismaService, { id: 1, role: 'BOSS', fullName: 'Boss' }, reports as unknown as ReportsService);
  return { db, reports, run: async (input: { from?: string; to?: string } = { from: '2026-11', to: '2026-12' }) => await tool.run(input) as string };
}

describe('TEAM-24 manager_performance', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-25T02:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('TEAM-24/RPT-01..04: sums the current buildings of each manager and counts tasks by Hà Nội day', async () => {
    const f = setup();
    const out = JSON.parse(await f.run());
    expect(out).toMatchObject({ from: '2026-11', to: '2026-12' });
    const [lan, toan] = out.managers;
    expect(lan.name).toBe('Lan');
    // 17 of 30 rooms, not the average of 80% and 10%.
    expect(lan.total).toEqual({ rooms: 30, occupied: 17, occupancyPercent: 56.67, revenue: 3300, costs: 400, outstanding: 550, overdue: 200 });
    expect(lan.buildings.map((b: { code: string }) => b.code)).toEqual(['CG01', 'DD01']);
    expect(lan.tasks).toEqual({ open: 2, openOverdue: 1, doneInPeriod: 2, doneLate: 1, dailyRunning: 1, dailyTicks: 2 });
    expect(toan).toMatchObject({ name: 'Toản', buildings: [], total: { rooms: 0, occupancyPercent: null }, tasks: { open: 0, doneInPeriod: 0 } });
    expect(out.unassigned.buildings.map((b: { code: string }) => b.code)).toEqual(['HD01', 'TX01']);
    expect(f.reports.occupancy).toHaveBeenCalledWith([10, 11, 12, 13], true);
    // Daily ticks are stored as dates, so the period starts at the date itself.
    expect(f.db.taskCompletion.findMany.mock.calls[0][0]).toMatchObject({ where: { onDate: { gte: day('2026-11-01'), lt: day('2027-01-01') } } });
  });

  it('TEAM-24/CHAT-23: asks the database for names only, never phone, email or task title', async () => {
    const f = setup(); await f.run();
    expect(f.db.user.findMany.mock.calls[0][0]).toMatchObject({ where: { role: 'MANAGER', isActive: true }, select: { id: true, fullName: true } });
    for (const call of [f.db.user.findMany, f.db.task.findMany, f.db.building.findMany]) {
      expect(JSON.stringify(call.mock.calls)).not.toMatch(/phone|email|title/u);
    }
  });

  it('TEAM-24: a Boss who lost the role gets no data', async () => {
    const f = setup('MANAGER');
    expect(await f.run()).toBe(OUT_OF_SCOPE_TEXT);
    expect(f.db.user.findMany).not.toHaveBeenCalled(); expect(f.reports.revenue).not.toHaveBeenCalled();
  });

  it('D-45 (13): defaults to the last 12 months and rejects a reversed range', async () => {
    expect(JSON.parse(await setup().run({}))).toMatchObject({ from: '2026-01', to: '2026-12' });
    expect(await setup().run({ from: '2026-12', to: '2026-11' })).toBe(STAFF_LOOKUP_FAILED_TEXT);
  });
});
