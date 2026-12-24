import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { InvoicesQueryDto } from '../billing/dto/invoices-query.dto.js';
import type { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import type { ContractsService } from '../contracts/contracts.service.js';
import type { DashboardService, DashboardView } from '../notifications/dashboard.service.js';
import { buildingIds } from '../reports/reports.controller.js';
import { reportRange } from '../reports/report-math.js';
import type { ReportsService } from '../reports/reports.service.js';
import type { RoomsService } from '../rooms/rooms.service.js';

export const STAFF_TOOL_NAMES = ['revenue_report', 'occupancy_report', 'today_work', 'list_rooms', 'get_invoice', 'list_rent_changes', 'get_contract', 'list_invoices'] as const;
export const STAFF_LIST_MAX = 20; // keeps tool results (tokens) small; `total` still tells the real count
export const OUT_OF_SCOPE_TEXT = 'Không có dữ liệu trong phạm vi của người hỏi (tòa không do người này phụ trách hoặc không tồn tại).';
export const STAFF_LOOKUP_FAILED_TEXT = 'Không lấy được số liệu. Đề nghị thử lại sau hoặc xem trang /ql/bao-cao.';
const ROOM_STATUSES = ['Trống', 'Đang thuê', 'Đã cọc', 'Bảo trì'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const logger = new Logger('StaffChatTools');

export interface StaffChatDeps {
  reports: ReportsService;
  dashboard: DashboardService;
  rooms: RoomsService;
  invoices: InvoiceQueriesService;
  contracts: ContractsService;
}

// CHAT-22: out of scope = Forbidden/NotFound from the service; other errors only by name, never a DB message.
export async function guarded(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    if (error instanceof ForbiddenException || error instanceof NotFoundException) return OUT_OF_SCOPE_TEXT;
    logger.warn(`staff chat tool failed: ${error instanceof Error ? error.name : 'unknown'}`);
    return STAFF_LOOKUP_FAILED_TEXT;
  }
}

class InvalidFilter extends Error {}
function recordId(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 2147483647) return value;
  throw new InvalidFilter('id');
}
function buildingFilter(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 2147483647) return value;
  throw new InvalidFilter('buildingId');
}
const invalid = (error: unknown) => (error instanceof InvalidFilter ? `Bộ lọc không hợp lệ: ${error.message}.` : null);

// CHAT-23: allow-lists. Only codes, counts, dates and amounts leave the BE — never names, phones, emails or free text.
type ContractRef = { code: string; room: { code: string }; building: { code: string; name: string } };
const where = (c: ContractRef) => ({ contractCode: c.code, roomCode: c.room.code, buildingCode: c.building.code, building: c.building.name });
const requests = (g: DashboardView['approvedRenewals']) => ({ count: g.count, items: g.items.map(i => ({ id: i.id, type: i.type, contractId: i.contractId })) });
const viewings = (g: DashboardView['newViewings']) => ({
  count: g.count,
  items: g.items.map(v => ({ id: v.id, roomCode: v.roomCode, building: v.buildingName, visitDate: v.visitDate, timeSlot: v.timeSlotLabel, status: v.statusLabel, overdue: v.overdue })),
});
const invoices = (g: DashboardView['overdueInvoices']) => ({
  count: g.count,
  items: g.items.map(i => ({ id: i.id, code: i.code, total: i.total, dueDate: i.dueDate, ...where(i.contract), link: `/ql/hoa-don/${i.id}` })),
});
const periods = (g: DashboardView['missedPeriods']) => ({
  count: g.count,
  items: g.items.map(p => ({ invoiceId: p.invoiceId, code: p.code, periodNo: p.periodNo, periodStart: p.periodStart, periodEnd: p.periodEnd, billingDate: p.billingDate, late: p.late, ...where(p.contract) })),
});
const contracts = (g: DashboardView['expiringContracts']) => ({ count: g.count, items: g.items.map(c => ({ endDate: c.endDate, ...where(c) })) });

// CHAT-27, CHAT-23: one invoice / contract by id, still only codes, dates, amounts and counts.
export function invoiceDetail(i: Awaited<ReturnType<InvoiceQueriesService['get']>>) {
  return {
    id: i.id, code: i.code, type: i.type, status: i.status, total: i.total, issueDate: i.issueDate, dueDate: i.dueDate,
    overdue: i.overdue, periodNo: i.periodNo, periodStart: i.periodStart, periodEnd: i.periodEnd, cancelled: i.status === 'CANCELLED',
    replacesId: i.replacesId, replacedById: i.replacedById, ...where(i.contract), link: `/ql/hoa-don/${i.id}`,
    lines: i.lines.map(l => ({ kind: l.kind, label: l.label, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount })),
    meterReadings: i.meterReadings.map(r => ({ kind: r.kind, value: r.value, readOn: r.readOn, isMeterReplaced: r.isMeterReplaced })),
    payment: i.payment && { amount: i.payment.amount, method: i.payment.method, paidAt: i.payment.paidAt },
  };
}
export function contractDetail(c: Awaited<ReturnType<ContractsService['get']>>) {
  return {
    id: c.id, code: c.code, status: c.status, startDate: c.startDate, endDate: c.endDate, termMonths: c.termMonths,
    rent: c.rent, deposit: c.deposit, roomCode: c.room.code, buildingCode: c.building.code, building: c.building.name,
    signedAt: c.signedAt, movedInAt: c.movedInAt, nextBillingDate: c.nextBillingDate, progress: c.progress,
    occupantCount: c.occupants.filter(o => o.moveOutDate === null).length,
    activeVehicleCount: c.vehicles.filter(v => v.isActive).length,
    depositInvoice: c.depositInvoice && { id: c.depositInvoice.id, status: c.depositInvoice.status, total: c.depositInvoice.total },
    previousContractId: c.previousContractId, nextContractId: c.nextContractId, renewalStartDate: c.renewalStartDate,
    link: `/ql/hop-dong/${c.id}`,
  };
}

export function todayWork(view: DashboardView) {
  return {
    pendingRequests: requests(view.pendingRequests),
    approvedRenewals: requests(view.approvedRenewals),
    ...(view.escalatedPaymentIssues ? { escalatedPaymentIssues: requests(view.escalatedPaymentIssues) } : {}),
    newViewings: viewings(view.newViewings),
    overlappingViewings: viewings(view.overlappingViewings),
    depositCancelledViewings: viewings(view.depositCancelledViewings),
    unpaidDeposits: invoices(view.unpaidDeposits),
    pendingPrices: view.pendingPrices,
    awaitingReadings: { ...periods(view.awaitingReadings), late: view.awaitingReadings.late },
    missedPeriods: periods(view.missedPeriods),
    overdueInvoices: invoices(view.overdueInvoices),
    expiringContracts: contracts(view.expiringContracts),
    expiredContracts: contracts(view.expiredContracts),
    renewalsWaiting: contracts(view.renewalsWaiting),
  };
}

// Every tool runs an existing staff service with the caller's account, so SCOPE-02 stays in the service (CHAT-22).
export function staffChatTools(user: AuthUser, deps: StaffChatDeps) {
  const building = { type: 'integer', minimum: 1, description: 'Building id; omit for every building in scope' } as const;
  return [
    betaTool({
      name: 'revenue_report',
      description: 'Monthly revenue, costs and profit (whole đồng), outstanding and overdue debt, deposits held; per building comparison for the whole scope. Months as YYYY-MM; default the last 12 months.',
      inputSchema: {
        type: 'object',
        properties: { buildingId: building, from: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' }, to: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } },
        additionalProperties: false,
      },
      run: async (input) => {
        try {
          const id = buildingFilter(input.buildingId);
          for (const month of [input.from, input.to]) if (month !== undefined && !MONTH.test(String(month))) throw new InvalidFilter('month');
          return guarded(() => deps.reports.revenue(buildingIds(user, id), true, reportRange(input.from, input.to)));
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'occupancy_report',
      description: 'Rooms, occupied (Đang thuê), vacant and occupancy percent, total and per building.',
      inputSchema: { type: 'object', properties: { buildingId: building }, additionalProperties: false },
      run: async (input) => {
        try {
          const id = buildingFilter(input.buildingId);
          return guarded(async () => {
            const view = await deps.reports.occupancy(buildingIds(user, id), true);
            const vacant = (v: { rooms: number; occupied: number }) => v.rooms - v.occupied;
            return { ...view, vacant: vacant(view), comparison: view.comparison?.map(b => ({ ...b, vacant: vacant(b) })) };
          });
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'today_work',
      description: "Today's work (the staff dashboard): pending requests, new and overlapping viewings, unpaid deposits, readings to record, missed periods, overdue invoices, contracts expiring or expired, renewals. Each group has a count and up to 5 items by code.",
      inputSchema: { type: 'object', properties: { buildingId: building }, additionalProperties: false },
      run: async (input) => {
        try {
          const id = buildingFilter(input.buildingId);
          return guarded(async () => todayWork(await deps.dashboard.get(user, { buildingId: id }, true)));
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'list_rooms',
      description: `Active rooms with status (${ROOM_STATUSES.join(', ')}), price, area, floor. Optional status filter. Returns total and at most ${STAFF_LIST_MAX} rooms.`,
      inputSchema: {
        type: 'object',
        properties: { buildingId: building, status: { type: 'string', enum: ROOM_STATUSES } },
        additionalProperties: false,
      },
      run: async (input) => {
        try {
          const id = buildingFilter(input.buildingId);
          if (input.status !== undefined && !ROOM_STATUSES.includes(String(input.status))) throw new InvalidFilter('status');
          return guarded(async () => {
            const rows = [];
            for (let page = 1; ; page++) {
              const result = await deps.rooms.list(user, { buildingId: id, page, limit: 100 });
              rows.push(...result.data);
              if (page * 100 >= result.meta.total) break;
            }
            const matching = input.status === undefined ? rows : rows.filter(r => r.status === input.status);
            return {
              total: matching.length,
              rooms: matching.slice(0, STAFF_LIST_MAX).map(r => ({
                id: r.id, code: r.code, buildingId: r.buildingId, floor: r.floor, areaM2: r.areaM2, price: r.price,
                maxOccupants: r.maxOccupants, status: r.status, link: '/ql/phong',
              })),
            };
          });
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'get_invoice',
      description: 'One invoice by id (e.g. the invoice page /ql/hoa-don/<id> the user is on): status, amounts, lines, meter readings, payment, room and building codes.',
      inputSchema: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } }, required: ['id'], additionalProperties: false },
      run: async (input) => {
        try {
          const id = recordId(input.id);
          return guarded(async () => invoiceDetail(await deps.invoices.get(user, id)));
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'list_rent_changes',
      description: 'Find negotiated rents across all accessible contracts from creation-time audit history. Call directly without contract IDs. Optional buildingId and page. total counts recorded changes; historical contracts without records cannot be verified using current listing prices.',
      inputSchema: { type: 'object', properties: { buildingId: building, page: { type: 'integer', minimum: 1 } }, additionalProperties: false },
      run: async input => {
        try {
          const id = buildingFilter(input.buildingId);
          const page = input.page === undefined ? 1 : recordId(input.page);
          return guarded(() => deps.contracts.recordedRentChanges(user, id, page, STAFF_LIST_MAX));
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'get_contract',
      description: 'One contract by id (e.g. the contract page /ql/hop-dong/<id> the user is on): status, dates, rent, deposit, progress, next billing date, occupant and vehicle counts, renewal links, and missedPeriods = billing periods already due that have no invoice yet (late, BIL-05/BIL-21).',
      inputSchema: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } }, required: ['id'], additionalProperties: false },
      run: async (input) => {
        try {
          const id = recordId(input.id);
          return guarded(async () => {
            const contract = await deps.contracts.get(user, id);
            // Same rule as the dashboard red card (it lists every missed period, not only 5), filtered to this contract.
            const work = await deps.dashboard.get(user, { buildingId: contract.building.id }, true);
            const missedPeriods = work.missedPeriods.items.filter(p => p.contract.id === contract.id)
              .map(p => ({ periodNo: p.periodNo, periodStart: p.periodStart, periodEnd: p.periodEnd, billingDate: p.billingDate }));
            return { ...contractDetail(contract), missedPeriods };
          });
        } catch (error) { return invalid(error) ?? STAFF_LOOKUP_FAILED_TEXT; }
      },
    }),
    betaTool({
      name: 'list_invoices',
      description: `Invoices, newest first. Filters: status (UNPAID, PAID, CANCELLED), overdue (true = unpaid after due date), type (DEPOSIT, MONTHLY, FINAL), period YYYY-MM. Returns total and at most ${STAFF_LIST_MAX} invoices by code with amount, due date, room and building.`,
      inputSchema: {
        type: 'object',
        properties: {
          buildingId: building,
          status: { type: 'string', enum: ['UNPAID', 'PAID', 'CANCELLED'] },
          overdue: { type: 'boolean' },
          type: { type: 'string', enum: ['DEPOSIT', 'MONTHLY', 'FINAL'] },
          period: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
        },
        additionalProperties: false,
      },
      run: async (input) => {
        // Same DTO and validation as GET /invoices, so the filters cannot reach the query unchecked.
        // Only the declared filters: the DTO also accepts `total` (bank reconciliation), which the bot does not need.
        const { buildingId, status, type, period } = input;
        const query = plainToInstance(InvoicesQueryDto, {
          buildingId, status, type, period, overdue: input.overdue === undefined ? undefined : String(input.overdue), page: 1, limit: STAFF_LIST_MAX,
        });
        const errors = await validate(query, { whitelist: true, forbidNonWhitelisted: true });
        if (errors.length) return `Bộ lọc không hợp lệ: ${errors.map(e => e.property).join(', ')}.`;
        return guarded(async () => {
          const result = await deps.invoices.list(user, query);
          return {
            total: result.meta.total,
            invoices: result.data.map(i => ({
              id: i.id, code: i.code, type: i.type, status: i.status, total: i.total, dueDate: i.dueDate, overdue: i.overdue,
              periodStart: i.periodStart, periodEnd: i.periodEnd, ...where(i.contract), link: `/ql/hoa-don/${i.id}`,
            })),
          };
        });
      },
    }),
  ];
}
