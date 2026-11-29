import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import type { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import type { ContractsService } from '../contracts/contracts.service.js';
import { tenantConsumption } from '../reports/me-consumption.query.js';
import type { RequestsService } from '../requests/requests.service.js';

export const TENANT_TOOL_NAMES = [
  'list_my_invoices', 'get_my_invoice', 'list_my_contracts', 'get_my_contract', 'my_consumption', 'list_my_requests', 'get_my_request',
] as const;
export const TENANT_LIST_MAX = 20; // A-T3: keeps tool results small; `total` still tells the real count
export const TENANT_NOT_FOUND_TEXT = 'Không tìm thấy dữ liệu này của người hỏi.';
export const TENANT_LOOKUP_FAILED_TEXT = 'Không lấy được dữ liệu. Đề nghị thử lại sau hoặc mở trang /thue.';

const logger = new Logger('TenantChatTools');

export interface TenantChatDeps {
  db: PrismaService;
  invoices: InvoiceQueriesService;
  contracts: ContractsService;
  requests: RequestsService;
}

// CHAT-32: another tenant's record is NotFound/Forbidden in the *Mine services; other errors only by name.
async function guarded(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    if (error instanceof NotFoundException || error instanceof ForbiddenException) return TENANT_NOT_FOUND_TEXT;
    logger.warn(`tenant chat tool failed: ${error instanceof Error ? error.name : 'unknown'}`);
    return TENANT_LOOKUP_FAILED_TEXT;
  }
}

class InvalidFilter extends Error {}
function intIn(value: unknown, name: string, min: number, max: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) return value;
  throw new InvalidFilter(name);
}
const optionalInt = (value: unknown, name: string, min: number, max: number) =>
  (value === undefined || value === null ? undefined : intIn(value, name, min, max));
async function validated(run: () => Promise<string>): Promise<string> {
  try {
    return await run();
  } catch (error) {
    return error instanceof InvalidFilter ? `Bộ lọc không hợp lệ: ${error.message}.` : TENANT_LOOKUP_FAILED_TEXT;
  }
}

// CHAT-33: allow-lists. Never VietQR/QR/bank, names, phones, birth dates, ID digits, plates, terms, notes or photos.
type InvoiceSummary = Awaited<ReturnType<InvoiceQueriesService['listMine']>>['data'][number];
type InvoiceDetail = Awaited<ReturnType<InvoiceQueriesService['getMine']>>;
type ContractSummary = Awaited<ReturnType<ContractsService['listMine']>>['data'][number];
type ContractDetail = Awaited<ReturnType<ContractsService['getMine']>>;
type RequestRow = Awaited<ReturnType<RequestsService['list']>>['data'][number];

export const myInvoiceItem = (i: InvoiceSummary) => ({
  id: i.id, code: i.code, type: i.type, status: i.status, total: i.total, dueDate: i.dueDate, overdue: i.overdue,
  periodStart: i.periodStart, periodEnd: i.periodEnd, roomCode: i.contract.room.code, building: i.contract.building.name,
  link: `/thue/hoa-don/${i.id}`,
});
export const myInvoice = (i: InvoiceDetail) => ({
  id: i.id, code: i.code, type: i.type, status: i.status, total: i.total, issueDate: i.issueDate, dueDate: i.dueDate,
  overdue: i.overdue, periodNo: i.periodNo, periodStart: i.periodStart, periodEnd: i.periodEnd,
  paid: i.status === 'PAID', cancelled: i.status === 'CANCELLED', replacesId: i.replacesId, replacedById: i.replacedById,
  contractCode: i.contract.code, roomCode: i.contract.room.code, building: i.contract.building.name,
  lines: i.lines.map(l => ({ kind: l.kind, label: l.label, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount })),
  meterReadings: i.meterReadings.map(r => ({ kind: r.kind, value: r.value, readOn: r.readOn, isMeterReplaced: r.isMeterReplaced })),
  payment: i.payment && { amount: i.payment.amount, method: i.payment.method, paidAt: i.payment.paidAt },
  link: `/thue/hoa-don/${i.id}`,
});
export const myContractItem = (c: ContractSummary) => ({
  id: c.id, code: c.code, status: c.status, startDate: c.startDate, endDate: c.endDate, termMonths: c.termMonths,
  rent: c.rent, deposit: c.deposit, roomCode: c.room.code, building: c.building.name, link: `/thue/hop-dong/${c.id}`,
});
export const myContract = (c: ContractDetail) => ({
  ...myContractItem(c), signedAt: c.signedAt, movedInAt: c.movedInAt, nextBillingDate: c.nextBillingDate, progress: c.progress,
  occupantCount: c.occupants.filter(o => o.moveOutDate === null).length,
  activeVehicleCount: c.vehicles.filter(v => v.isActive).length,
  depositInvoice: c.depositInvoice && { id: c.depositInvoice.id, status: c.depositInvoice.status, total: c.depositInvoice.total },
});
// A-T4: the tenant's own title/description go to Claude (owner 30/11/2026); payload (other people), photos and staff notes do not.
export const myRequest = (r: RequestRow) => ({
  id: r.id, contractId: r.contractId, type: r.type, status: r.status, title: r.title, description: r.description, cost: r.cost,
  createdAt: r.createdAt, resolvedAt: r.resolvedAt, closedAt: r.closedAt, link: `/thue/yeu-cau/${r.id}`,
});

// Every tool runs an existing tenant service with the caller's account, so SCOPE-03 stays in the service (CHAT-32).
export function tenantChatTools(user: AuthUser, deps: TenantChatDeps) {
  const page = { page: 1, limit: TENANT_LIST_MAX };
  const byId = { type: 'object', properties: { id: { type: 'integer', minimum: 1 } }, required: ['id'], additionalProperties: false } as const;
  const none = { type: 'object', properties: {}, additionalProperties: false } as const;
  return [
    betaTool({
      name: 'list_my_invoices',
      description: `The tenant's own invoices, newest first: code, type, status, total, due date, overdue, period. Total plus at most ${TENANT_LIST_MAX}.`,
      inputSchema: none,
      run: async () => guarded(async () => {
        const result = await deps.invoices.listMine(user, page);
        return { total: result.meta.total, invoices: result.data.map(myInvoiceItem) };
      }),
    }),
    betaTool({
      name: 'get_my_invoice',
      description: 'One of the tenant\'s invoices by id (e.g. the page /thue/hoa-don/<id>): lines (rent, electricity, water, services), meter readings, amounts, due date, payment. Paying is done on its page.',
      inputSchema: byId,
      run: async (input) => validated(async () => {
        const id = intIn(input.id, 'id', 1, 2147483647);
        return guarded(async () => myInvoice(await deps.invoices.getMine(user, id)));
      }),
    }),
    betaTool({
      name: 'list_my_contracts',
      description: `The tenant's own contracts, newest first: code, status, dates, rent, deposit, room. Total plus at most ${TENANT_LIST_MAX}.`,
      inputSchema: none,
      run: async () => guarded(async () => {
        const result = await deps.contracts.listMine(user, page);
        return { total: result.meta.total, contracts: result.data.map(myContractItem) };
      }),
    }),
    betaTool({
      name: 'get_my_contract',
      description: 'One of the tenant\'s contracts by id (e.g. the page /thue/hop-dong/<id>): dates, rent, deposit, progress, next billing date, number of people and vehicles.',
      inputSchema: byId,
      run: async (input) => validated(async () => {
        const id = intIn(input.id, 'id', 1, 2147483647);
        return guarded(async () => myContract(await deps.contracts.getMine(user, id)));
      }),
    }),
    betaTool({
      name: 'my_consumption',
      description: 'Electricity (kWh) and water (m³) used per billed period, oldest first, for the active contract or a given own contract. periods 1..6 (default 6).',
      inputSchema: {
        type: 'object',
        properties: { periods: { type: 'integer', minimum: 1, maximum: 6 }, contractId: { type: 'integer', minimum: 1 } },
        additionalProperties: false,
      },
      run: async (input) => validated(async () => {
        const query = { periods: optionalInt(input.periods, 'periods', 1, 6), contractId: optionalInt(input.contractId, 'contractId', 1, 2147483647) };
        return guarded(() => tenantConsumption(deps.db, user, query));
      }),
    }),
    betaTool({
      name: 'list_my_requests',
      description: `The tenant's own requests (incident, renewal, move out, occupant change…), newest first: type, status, title, description, cost, dates. Total plus at most ${TENANT_LIST_MAX}.`,
      inputSchema: none,
      run: async () => guarded(async () => {
        // Same where as GET /me/requests (SCOPE-03).
        const result = await deps.requests.list({ createdById: user.id, contract: { tenantId: user.id } }, page, true);
        return { total: result.meta.total, requests: result.data.map(myRequest) };
      }),
    }),
    betaTool({
      name: 'get_my_request',
      description: 'One of the tenant\'s own requests by id (e.g. the page /thue/yeu-cau/<id>), even an old one outside the latest 20.',
      inputSchema: byId,
      run: async (input) => validated(async () => {
        const id = intIn(input.id, 'id', 1, 2147483647);
        return guarded(async () => {
          // Same own-request where as GET /me/requests plus the id (SCOPE-03); not one of theirs = not found.
          const result = await deps.requests.list({ id, createdById: user.id, contract: { tenantId: user.id } }, { page: 1, limit: 1 }, true);
          if (!result.data[0]) throw new NotFoundException();
          return myRequest(result.data[0]);
        });
      }),
    }),
  ];
}
