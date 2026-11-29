import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../app.setup.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MustChangePasswordGuard } from '../../common/guards/must-change-password.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { InvoiceQueriesService } from '../billing/invoice-queries.service.js';
import { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { DashboardService } from '../notifications/dashboard.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { RequestsService } from '../requests/requests.service.js';
import { PublicRoomsService } from '../rooms/public-rooms.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { ANTHROPIC_CLIENT } from './anthropic.provider.js';
import { ChatbotModule } from './chatbot.module.js';

// CHAT-30, CHAT-32 HTTP contract. Real JWT/role/password guards (users read from the faked DB edge), ValidationPipe,
// controller, TenantChatService, the tenant tools and the error filter run through an HTTP server; only the Anthropic
// client, the database and the services behind the tools are faked.

const users = new Map<number, { id: number; role: string; isActive: boolean; mustChangePassword: boolean; passwordHash: string }>(
  ([[1, 'BOSS', false], [2, 'MANAGER', false], [3, 'TENANT', false], [4, 'GUEST', false], [6, 'TENANT', true]] as const).map(([id, role, pcr]) =>
    [id, { id, role, isActive: true, mustChangePassword: pcr, passwordHash: '' }]),
);
const db = {
  user: { findUnique: vi.fn(async ({ where }: { where: { id: number } }) => users.get(where.id) ?? null) },
  building: { findMany: vi.fn(async () => []) },
};
const invoices = { listMine: vi.fn(async () => new Paginated([], { page: 1, limit: 20, total: 0 })), getMine: vi.fn(), list: vi.fn(), get: vi.fn() };

describe('POST /api/v1/me/chat (CHAT-30, CHAT-32)', () => {
  let app: INestApplication;
  let tokens: TokenService;
  const toolRunner = vi.fn();
  const bearer = async (id: number) => `Bearer ${await tokens.signAccessToken({ id, role: users.get(id)!.role as never, passwordHash: '' })}`;
  const post = async (id: number | null, body: unknown = { messages: [{ role: 'user', content: 'Tôi còn nợ hóa đơn nào?' }] }) => {
    const req = request(app.getHttpServer()).post('/api/v1/me/chat');
    return (id === null ? req : req.set('Authorization', await bearer(id))).send(body as object);
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'draft-only-test-secret-never-used-outside-this-process';
    const testingModule = Test.createTestingModule({
      imports: [JwtModule.register({}), ChatbotModule],
      providers: [
        TokenService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: MustChangePasswordGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    });
    testingModule.overrideProvider(PrismaService).useValue(db);
    testingModule.overrideProvider(ANTHROPIC_CLIENT).useValue({ beta: { messages: { toolRunner } } });
    testingModule.overrideProvider(InvoiceQueriesService).useValue(invoices);
    testingModule.overrideProvider(ContractsService).useValue({ listMine: vi.fn(), getMine: vi.fn(), get: vi.fn() });
    testingModule.overrideProvider(RequestsService).useValue({ list: vi.fn() });
    testingModule.overrideProvider(ReportsService).useValue({ revenue: vi.fn(), occupancy: vi.fn() });
    testingModule.overrideProvider(DashboardService).useValue({ get: vi.fn() });
    testingModule.overrideProvider(RoomsService).useValue({ list: vi.fn() });
    testingModule.overrideProvider(PublicRoomsService).useValue({ list: vi.fn(), detail: vi.fn() });
    testingModule.overrideProvider(PublicBuildingsService).useValue({ locations: vi.fn(), detail: vi.fn() });
    const moduleRef = await testingModule.compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = moduleRef.get(TokenService);
  });
  afterAll(async () => { await app.close(); delete process.env.JWT_SECRET; });
  beforeEach(() => {
    toolRunner.mockReset();
    invoices.listMine.mockClear();
    // The model asks list_my_invoices once, then answers.
    toolRunner.mockImplementation(async (params: { tools: { name: string; run: (i: unknown) => Promise<string> }[] }) => {
      const out = await params.tools.find(t => t.name === 'list_my_invoices')!.run({});
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: `OK ${out}` }] };
    });
  });

  it('CHAT-30: no token -> 401; GUEST, BOSS and MANAGER -> 403 FORBIDDEN; the model is never called', async () => {
    expect((await post(null)).status).toBe(401);
    for (const id of [4, 1, 2]) {
      const res = await post(id);
      expect(res.status, String(id)).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expect(toolRunner).not.toHaveBeenCalled();
  });

  it('CHAT-30 [ASSUMPTION]: a tenant who must change the password first gets PASSWORD_CHANGE_REQUIRED like every /me route', async () => {
    const res = await post(6);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect(toolRunner).not.toHaveBeenCalled();
  });

  it('CHAT-30, CHAT-32: a tenant gets 200 { data: { reply } } with no-store, and the tools read with that tenant account', async () => {
    const res = await post(3, { messages: [{ role: 'user', content: 'Hóa đơn này?' }], page: '/thue/hoa-don/7', roomId: 101 });
    expect(res.status).toBe(200);
    expect(res.body.data.reply).toBe('OK {"total":0,"invoices":[]}');
    expect(res.headers['cache-control']).toBe('no-store');
    expect((invoices.listMine.mock.calls[0] as unknown[])[0]).toMatchObject({ id: 3, role: 'TENANT' });
  });

  it('CHAT-30: the body follows CHAT-01 and CHAT-37 (bad conversation or page -> 400); a 2 MB image body is accepted', async () => {
    for (const body of [{ messages: [] }, { messages: [{ role: 'user', content: 'x'.repeat(501) }] }, { messages: [{ role: 'user', content: 'a' }], page: '/Thue/HOA-DON' }]) {
      const res = await post(3, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    const image = { mediaType: 'image/jpeg', data: Buffer.alloc(1_500_000, 7).toString('base64') };
    expect((await post(3, { messages: [{ role: 'user', content: 'Ảnh này?' }], image })).status).toBe(200);
  });
});
