import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { inProcessHttp } from '../../../test/fixtures/in-process-http.js';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { createFakePrisma } from '../../../test/fixtures/fake-prisma.js';

describe('SVC-01..05 service inquiry HTTP boundary', () => {
  let app: INestApplication;
  let manager: string, tenant: string;
  const payload = { serviceKey: 'drains', customerName: 'Resident', phone: '0900000004', buildingCode: 'CG01', roomCode: '203', note: 'Drain blocked, please call' };
  const findContract = vi.fn(), createInquiry = vi.fn();
  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-service-inquiries');
    const db = await createFakePrisma();
    db.account('tenant').mustChangePassword = false;
    const tx = { $queryRaw: vi.fn(), contract: { findFirst: findContract }, serviceInquiry: { create: createInquiry } };
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService)
      .useValue({ ...db, ...tx, $transaction: (run: (t: typeof tx) => unknown) => run(tx) }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    const tokens = app.get(TokenService);
    manager = await tokens.signAccessToken({ id: 2, role: 'MANAGER' });
    tenant = await tokens.signAccessToken({ id: 4, role: 'TENANT' });
  });
  afterAll(async () => { await app.close(); vi.unstubAllEnvs(); });
  const post = (body: unknown, lang = 'vi') => inProcessHttp(app, 'POST', '/api/v1/public/service-inquiries', body, { 'Accept-Language': lang });

  it('INQ-01/02: visitors cannot choose the recipient and tenants cannot read or handle public inquiries', async () => {
    const submitted = await inProcessHttp(app, 'POST', '/api/v1/public/inquiries', {
      submissionKey: '9fe70abd-1cfb-483f-b03c-ce05945cc368', source: 'CONTACT', customerName: 'Guest',
      phone: '0900000004', recipientId: 2,
    });
    expect(submitted.status).toBe(400);
    const headers = { Authorization: 'Bearer ' + tenant };
    expect((await inProcessHttp(app, 'GET', '/api/v1/staff/inquiries')).status).toBe(401);
    expect((await inProcessHttp(app, 'GET', '/api/v1/staff/inquiries', undefined, headers)).status).toBe(403);
    expect((await inProcessHttp(app, 'PATCH', '/api/v1/staff/inquiries/1/handle', {}, headers)).status).toBe(403);
  });

  it('SVC-01: requires every field and rejects client-supplied manager, scope or status', async () => {
    for (const field of Object.keys(payload)) expect((await post({ ...payload, [field]: '' })).status).toBe(400);
    for (const field of ['managerId', 'buildingId', 'contractId', 'status']) expect((await post({ ...payload, [field]: 1 })).status).toBe(400);
    expect(createInquiry).not.toHaveBeenCalled();
  });

  it('SVC-01/05: mismatch has the requested Vietnamese message, is private and localized', async () => {
    findContract.mockResolvedValue(null);
    const viResponse = await post(payload);
    expect(viResponse.status).toBe(400);
    expect(viResponse.body).toEqual({ error: { code: 'SERVICE_ROOM_PHONE_MISMATCH', message: 'Số điện thoại không khớp với phòng' } });
    const enResponse = await post(payload, 'en');
    expect(enResponse.status).toBe(400);
    expect(enResponse.body).toEqual({ error: { code: 'SERVICE_ROOM_PHONE_MISMATCH', message: 'The phone number does not match this room' } });
    expect(enResponse.headers['cache-control']).toBe('no-store');
  });

  it('SVC-01/02: verified public submission acknowledges persistence without exposing resident data', async () => {
    findContract.mockResolvedValue({ id: 9, buildingId: 1, roomId: 3, room: { code: '203' } });
    createInquiry.mockResolvedValue({ id: 12 });
    const result = await post(payload);
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ data: { received: true, reference: 12 } });
    expect(result.headers['cache-control']).toBe('no-store');
    expect(createInquiry).toHaveBeenCalledOnce();
  });

  it('SVC-03: anonymous and tenant callers cannot read the staff inbox', async () => {
    expect((await inProcessHttp(app, 'GET', '/api/v1/service-inquiries')).status).toBe(401);
    expect((await inProcessHttp(app, 'GET', '/api/v1/service-inquiries', undefined, { Authorization: 'Bearer ' + tenant })).status).toBe(403);
  });

  it('SVC-03/04: anonymous and tenant callers cannot change inquiry state', async () => {
    const body = { expectedStatus: 'NEW', status: 'CONTACTED' };
    expect((await inProcessHttp(app, 'PATCH', '/api/v1/service-inquiries/12', body)).status).toBe(401);
    expect((await inProcessHttp(app, 'PATCH', '/api/v1/service-inquiries/12', body, { Authorization: 'Bearer ' + tenant })).status).toBe(403);
  });

  it('SVC-04: rejects invalid status and ID before invoking staff storage', async () => {
    expect((await inProcessHttp(app, 'PATCH', '/api/v1/service-inquiries/12', { expectedStatus: 'NEW', status: 'APPROVED' }, { Authorization: 'Bearer ' + manager })).status).toBe(400);
    expect((await inProcessHttp(app, 'PATCH', '/api/v1/service-inquiries/invalid', { expectedStatus: 'NEW', status: 'CONTACTED' }, { Authorization: 'Bearer ' + manager })).status).toBe(400);
  });
});
