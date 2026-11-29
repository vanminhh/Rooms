import { HttpException, Logger, NotFoundException } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { Paginated } from '../../common/pagination.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import type { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import type { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import type { ContractsService } from '../contracts/contracts.service.js';
import type { RequestsService } from '../requests/requests.service.js';
import type { PublicRoomsService } from '../rooms/public-rooms.service.js';
import { CHAT_TOOL_NAMES } from './chat-tools.js';
import { ChatbotService } from './chatbot.service.js';
import type { ChatRequestDto } from './dto/chat.dto.js';
import { TENANT_CHAT_INSTRUCTIONS } from './tenant-chat-prompt.js';
import { TENANT_NOT_FOUND_TEXT, TENANT_TOOL_NAMES, tenantChatTools } from './tenant-chat-tools.js';
import { TENANT_CHAT_RATE_MAX, TenantChatService } from './tenant-chat.service.js';

// Unit under test: TenantChatService + tenantChatTools. Only the Anthropic client (external provider) is faked; the tenant
// *Mine services and the DB are stubbed edges (their SCOPE-03 rules are tested in billing/contracts/requests specs).

const tenant: AuthUser = { id: 4, role: 'TENANT', mustChangePassword: false, buildingIds: [] };
const other: AuthUser = { id: 9, role: 'TENANT', mustChangePassword: false, buildingIds: [] };

// Personal and payment data the stubs return; none of it may reach a tool result (CHAT-33).
const SECRET = ['Nguyễn Văn An', '0912345678', 'an@example.vn', 'Trần Thị Ở', '0987654321', '2001-02-03', '5678', '29A-12345',
  'VCB 0011223344', 'https://qr/img.png', 'Điều khoản riêng', 'Nhầm số liệu', 'https://img/meter.jpg', 'Lê Người Thêm', '0901112222'];
const contractRef = { id: 5, code: 'HD5', status: 'ACTIVE', room: { id: 101, code: 'P203' }, building: { id: 10, code: 'CG01', name: 'Tòa Cầu Giấy' },
  tenant: { id: 4, fullName: 'Nguyễn Văn An', phone: '0912345678' } };
const INVOICE_ITEM = { id: 7, type: 'MONTHLY', status: 'UNPAID', periodNo: 2, periodStart: '2026-11-01', periodEnd: '2026-11-30', issueDate: '2026-12-01',
  dueDate: '2026-12-10', total: 2_984_000, code: 'TT7', overdue: false, contract: contractRef };
const INVOICE = { ...INVOICE_ITEM, cancelReason: 'Nhầm số liệu', replacesId: null, replacedById: null,
  lines: [{ kind: 'ELECTRIC', label: 'Tiền điện', quantity: 120, unitPrice: 3_000, amount: 360_000, meta: { consumption: 120, note: 'Trần Thị Ở' } }],
  meterReadings: [{ id: 1, kind: 'ELECTRIC', value: 1520, readOn: '2026-11-30', isMeterReplaced: false, oldMeterFinal: null, photoUrl: 'https://img/meter.jpg' }],
  payment: null, vietqr: { bankAccount: 'VCB 0011223344' }, qrImageUrl: 'https://qr/img.png' };
const CONTRACT_ITEM = { id: 5, code: 'HD5', status: 'ACTIVE', startDate: '2026-09-15', endDate: '2027-03-14', termMonths: 6, rent: 2_400_000,
  deposit: 2_400_000, room: { id: 101, code: 'P203' }, building: { id: 10, code: 'CG01', name: 'Tòa Cầu Giấy' },
  tenant: { id: 4, fullName: 'Nguyễn Văn An', phone: '0912345678', email: 'an@example.vn' } };
const CONTRACT = { ...CONTRACT_ITEM, terms: 'Điều khoản riêng', signedAt: '2026-09-10T03:00:00.000Z', movedInAt: null, nextBillingDate: '2026-12-01',
  progress: { elapsed: 2, total: 6 },
  occupants: [
    { id: 1, fullName: 'Nguyễn Văn An', phone: '0912345678', dateOfBirth: '2001-02-03', isSigner: true, idNumberLast4: '5678', moveOutDate: null },
    { id: 2, fullName: 'Trần Thị Ở', phone: '0987654321', dateOfBirth: null, isSigner: false, idNumberLast4: null, moveOutDate: null },
    { id: 3, fullName: 'Lê Người Thêm', phone: '0901112222', dateOfBirth: null, isSigner: false, idNumberLast4: null, moveOutDate: '2026-10-01' },
  ],
  vehicles: [{ id: 1, plate: '29A-12345', isActive: true }, { id: 2, plate: '30B-1', isActive: false }],
  depositInvoice: { id: 4, status: 'PAID', total: 2_400_000, vietqr: { bankAccount: 'VCB 0011223344' }, qrImageUrl: 'https://qr/img.png' },
  settlement: { note: 'Nhầm số liệu' }, parkingServices: [] };
const REQUEST = { id: 3, contractId: 5, type: 'OCCUPANT_CHANGE', status: 'PENDING', title: 'Thêm người ở', description: 'Em gái tôi ở cùng',
  cost: null, createdAt: '2026-11-20T03:00:00.000Z', resolvedAt: null, closedAt: null, photos: ['https://img/meter.jpg'], decisionNote: 'Nhầm số liệu',
  payload: { add: [{ fullName: 'Lê Người Thêm', phone: '0901112222' }] }, handledById: 2, reviewComment: null };

function stubs() {
  const invoices = {
    listMine: vi.fn(async () => new Paginated([INVOICE_ITEM], { page: 1, limit: 20, total: 1 })),
    getMine: vi.fn(async (actor: AuthUser, id: number) => { if (actor.id !== 4 || id !== 7) throw new NotFoundException(ErrorCode.NOT_FOUND); return INVOICE; }),
  };
  const contracts = {
    listMine: vi.fn(async () => new Paginated([CONTRACT_ITEM], { page: 1, limit: 20, total: 1 })),
    getMine: vi.fn(async (actor: AuthUser, id: number) => { if (actor.id !== 4 || id !== 5) throw new NotFoundException(ErrorCode.NOT_FOUND); return CONTRACT; }),
  };
  const requests = { list: vi.fn(async () => new Paginated([REQUEST], { page: 1, limit: 20, total: 1 })) };
  // The consumption query reads contract, invoices and readings straight from the DB edge.
  const db = {
    contract: { findFirst: vi.fn(async ({ where }: { where: { tenantId: number; id?: number } }) => (where.tenantId === 4 && (where.id ?? 5) === 5 ? { id: 5 } : null)) },
    invoice: { findMany: vi.fn(async () => [{ periodNo: 2, periodStart: new Date('2026-11-01T00:00:00Z'), periodEnd: new Date('2026-11-30T00:00:00Z'), meterReadings: [],
      lines: [{ kind: 'ELECTRIC', meta: { consumption: 120 } }, { kind: 'WATER', meta: { consumption: 4 } }] }]) },
    meterReading: { findMany: vi.fn(async () => []) },
  };
  const deps = {
    db: db as unknown as PrismaService, invoices: invoices as unknown as InvoiceQueriesService,
    contracts: contracts as unknown as ContractsService, requests: requests as unknown as RequestsService,
  };
  return { invoices, contracts, requests, db, deps };
}
const tool = (user: AuthUser, deps: ReturnType<typeof stubs>['deps'], name: string) =>
  tenantChatTools(user, deps).find(t => t.name === name)! as unknown as { run: (input: Record<string, unknown>) => Promise<string> };

const message = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hóa đơn TT7: 2.984.000 đ, hạn 10/12/2026.' }] };
function service() {
  const toolRunner = vi.fn(async () => message);
  const client = { beta: { messages: { toolRunner } } } as unknown as Anthropic;
  const { deps } = stubs();
  const chat = new ChatbotService(client, {} as never, {} as never);
  const rooms = { list: vi.fn(), detail: vi.fn() } as unknown as PublicRoomsService;
  const buildings = { locations: vi.fn(), detail: vi.fn() } as unknown as PublicBuildingsService;
  return { toolRunner, tenantChat: new TenantChatService(chat, deps.db, deps.invoices, deps.contracts, deps.requests, rooms, buildings) };
}
const ask = (text = 'Tôi còn nợ hóa đơn nào?'): ChatRequestDto => ({ messages: [{ role: 'user', content: text }] });

describe('TenantChatService (CHAT-30..37)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('CHAT-31, CHAT-34: Haiku 5.5 with the 6 own-data tools plus the 4 public room tools, 6 model calls, 25 s, page and room facts', async () => {
    const { toolRunner, tenantChat } = service();
    await tenantChat.reply(Object.assign(ask(), { page: '/thue/hoa-don/7', roomId: 101 }), tenant, 'vi');
    const [params, options] = toolRunner.mock.calls[0] as unknown as [{ model: string; max_iterations: number; tools: { name: string }[]; system: { text: string }[] }, { signal: AbortSignal }];
    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.max_iterations).toBe(6);
    expect(params.tools.map(t => t.name)).toEqual([...TENANT_TOOL_NAMES, ...CHAT_TOOL_NAMES, 'page_guide']);
    expect(params.system[0].text).toBe(TENANT_CHAT_INSTRUCTIONS);
    expect(params.system[1].text).toContain('The tenant is on the page /thue/hoa-don/7.');
    expect(params.system[1].text).toContain('room id 101');
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('CHAT-31: 30 questions per tenant account per hour pass, the 31st is TOO_MANY_REQUESTS; another tenant is not affected', async () => {
    const { toolRunner, tenantChat } = service();
    for (let i = 0; i < TENANT_CHAT_RATE_MAX; i++) await tenantChat.reply(ask(), tenant, 'vi');
    const error = await tenantChat.reply(ask(), tenant, 'vi').then(() => null, (e: unknown) => e);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(JSON.stringify((error as HttpException).getResponse())).toContain(ErrorCode.TOO_MANY_REQUESTS);
    expect(toolRunner).toHaveBeenCalledTimes(30);
    await tenantChat.reply(ask(), other, 'vi');
    expect(toolRunner).toHaveBeenCalledTimes(31);
  });
});

describe('tenantChatTools (CHAT-32..34)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('CHAT-32: another tenant\'s invoice or contract, or another tenant asking, is "not found" and shows no figures', async () => {
    const { deps } = stubs();
    expect(await tool(tenant, deps, 'get_my_invoice').run({ id: 8 })).toBe(TENANT_NOT_FOUND_TEXT);
    expect(await tool(other, deps, 'get_my_invoice').run({ id: 7 })).toBe(TENANT_NOT_FOUND_TEXT);
    expect(await tool(other, deps, 'get_my_contract').run({ id: 5 })).toBe(TENANT_NOT_FOUND_TEXT);
    expect(await tool(tenant, deps, 'my_consumption').run({ contractId: 6 })).toBe(TENANT_NOT_FOUND_TEXT);
  });

  it('CHAT-32: lists use the caller account (own invoices, contracts, and the GET /me/requests where)', async () => {
    const { invoices, contracts, requests, deps } = stubs();
    for (const name of ['list_my_invoices', 'list_my_contracts', 'list_my_requests']) await tool(tenant, deps, name).run({});
    expect(invoices.listMine).toHaveBeenCalledWith(tenant, { page: 1, limit: 20 });
    expect(contracts.listMine).toHaveBeenCalledWith(tenant, { page: 1, limit: 20 });
    expect(requests.list).toHaveBeenCalledWith({ createdById: 4, contract: { tenantId: 4 } }, { page: 1, limit: 20 }, true);
  });

  it('CHAT-33: no tool result carries names, phones, birth dates, ID digits, plates, VietQR/QR, terms, notes, payload or photos', async () => {
    const { deps } = stubs();
    const outputs = await Promise.all(TENANT_TOOL_NAMES.map(name => tool(tenant, deps, name).run(
      name === 'get_my_invoice' ? { id: 7 } : name === 'get_my_contract' ? { id: 5 } : name === 'get_my_request' ? { id: 3 } : {})));
    for (const [i, out] of outputs.entries()) {
      expect(out, TENANT_TOOL_NAMES[i]).not.toBe(TENANT_NOT_FOUND_TEXT);
      for (const value of SECRET) expect(out, `${TENANT_TOOL_NAMES[i]} leaks ${value}`).not.toContain(value);
      expect(out).not.toMatch(/fullName|phone|email|dateOfBirth|idNumber|plate|vietqr|qrImage|terms|cancelReason|decisionNote|payload|photo|meta"/i);
    }
  });

  it('CHAT-33: the invoice keeps its lines, readings and amounts; the contract counts current people and active vehicles only', async () => {
    const { deps } = stubs();
    const invoice = JSON.parse(await tool(tenant, deps, 'get_my_invoice').run({ id: 7 }));
    expect(invoice).toMatchObject({ code: 'TT7', total: 2_984_000, dueDate: '2026-12-10', paid: false, roomCode: 'P203', link: '/thue/hoa-don/7',
      lines: [{ kind: 'ELECTRIC', label: 'Tiền điện', quantity: 120, unitPrice: 3_000, amount: 360_000 }],
      meterReadings: [{ kind: 'ELECTRIC', value: 1520, readOn: '2026-11-30', isMeterReplaced: false }], payment: null });
    const contract = JSON.parse(await tool(tenant, deps, 'get_my_contract').run({ id: 5 }));
    expect(contract).toMatchObject({ code: 'HD5', rent: 2_400_000, endDate: '2027-03-14', nextBillingDate: '2026-12-01',
      occupantCount: 2, activeVehicleCount: 1, depositInvoice: { id: 4, status: 'PAID', total: 2_400_000 }, link: '/thue/hop-dong/5' });
    const use = JSON.parse(await tool(tenant, deps, 'my_consumption').run({ periods: 1 }));
    expect(use).toEqual([{ contractId: 5, periodNo: 2, periodStart: '2026-11-01', periodEnd: '2026-11-30', electricKwh: 120, waterM3: 4 }]);
    const requests = JSON.parse(await tool(tenant, deps, 'list_my_requests').run({}));
    expect(requests.requests[0]).toEqual({ id: 3, contractId: 5, type: 'OCCUPANT_CHANGE', status: 'PENDING', title: 'Thêm người ở',
      description: 'Em gái tôi ở cùng', cost: null, createdAt: '2026-11-20T03:00:00.000Z', resolvedAt: null, closedAt: null, link: '/thue/yeu-cau/3' });
  });

  it('CHAT-32, CHAT-37: get_my_request reads one own request by id with the GET /me/requests where; none found = not found', async () => {
    const { requests, deps } = stubs();
    const one = JSON.parse(await tool(tenant, deps, 'get_my_request').run({ id: 3 }));
    expect(requests.list).toHaveBeenCalledWith({ id: 3, createdById: 4, contract: { tenantId: 4 } }, { page: 1, limit: 1 }, true);
    expect(one).toMatchObject({ id: 3, status: 'PENDING', title: 'Thêm người ở', link: '/thue/yeu-cau/3' });
    requests.list.mockResolvedValueOnce(new Paginated([], { page: 1, limit: 1, total: 0 }));
    expect(await tool(other, deps, 'get_my_request').run({ id: 3 })).toBe(TENANT_NOT_FOUND_TEXT);
  });

  it('CHAT-34: bad ids or periods never reach a service; periods 1 and 6 are the bounds', async () => {
    const { invoices, contracts, db, deps } = stubs();
    for (const id of [0, 2147483648, '7', undefined]) expect(await tool(tenant, deps, 'get_my_invoice').run({ id })).toContain('Bộ lọc không hợp lệ');
    expect(await tool(tenant, deps, 'get_my_contract').run({ id: 1.5 })).toContain('Bộ lọc không hợp lệ');
    expect(await tool(tenant, deps, 'my_consumption').run({ periods: 7 })).toContain('Bộ lọc không hợp lệ');
    expect(await tool(tenant, deps, 'my_consumption').run({ periods: 0 })).toContain('Bộ lọc không hợp lệ');
    expect(invoices.getMine).not.toHaveBeenCalled();
    expect(contracts.getMine).not.toHaveBeenCalled();
    expect(db.contract.findFirst).not.toHaveBeenCalled();
    for (const periods of [1, 6]) expect(await tool(tenant, deps, 'my_consumption').run({ periods })).not.toContain('Bộ lọc');
  });

  it('CHAT-36: a failing lookup logs only the error name', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { invoices, deps } = stubs();
    invoices.listMine.mockRejectedValueOnce(new Error('relation "invoices" does not exist'));
    const out = await tool(tenant, deps, 'list_my_invoices').run({});
    expect(out).not.toContain('relation');
    expect(warn).toHaveBeenCalledWith('tenant chat tool failed: Error');
  });
});
