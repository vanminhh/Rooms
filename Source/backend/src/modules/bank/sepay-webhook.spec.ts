import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { fixtureSettingQuery } from '../../../test/fixtures/setting-query.js';
import { AppModule } from '../../app.module.js';
import { BankService } from './bank.service.js';
import { BANK_ADAPTER } from './webhook-adapter.js';
import { sepayAdapter } from './sepay-adapter.js';
import type { TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../app.setup.js';

const secret = 'fixture-key';
const event = { id: 92704, gateway: 'MBBank', transactionDate: '2024-07-02 11:08:33', accountNumber: '1017588888',
  subAccount: '', code: null, content: 'TT1523 P203', transferType: 'in', transferAmount: 5000000 };
function signed(body = event, key = secret) {
  const rawBody = Buffer.from(JSON.stringify(body, null, 2));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', key).update(timestamp + '.').update(rawBody).digest('hex');
  return { body, rawBody, headers: { 'x-sepay-signature': 'sha256=' + signature, 'x-sepay-timestamp': timestamp } };
}

// Only the database is replaced. Signature verification, parsing, matching and notification logic run together.
const db = {
  setting: { findUnique: vi.fn() }, bankTransaction: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
  buildingSetting: { findUnique: vi.fn(), findMany: vi.fn() },
  $transaction: vi.fn(), $queryRaw: vi.fn(), invoice: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
  payment: { create: vi.fn() }, auditLog: { create: vi.fn() }, notification: { create: vi.fn() }, building: { findMany: vi.fn() }, user: { findFirst: vi.fn() },
};
let moduleRef: TestingModule;
let bank: BankService;
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('BANK_WEBHOOK_SECRET', secret);
  db.setting.findUnique.mockResolvedValue({ value: { accountNo: event.accountNumber } });
  db.buildingSetting.findUnique.mockResolvedValue(null);
  db.buildingSetting.findMany.mockResolvedValue([]);
  db.$queryRaw.mockImplementation(async (sql: TemplateStringsArray, ...args: unknown[]) => await fixtureSettingQuery(db, sql, ...args) ?? []);
  db.$transaction.mockImplementation((work: (tx: typeof db) => Promise<unknown>) => work(db));
  db.bankTransaction.create.mockResolvedValue({ id: 12 });
  db.invoice.findUnique.mockResolvedValue({ total: 5000000, status: 'UNPAID', contract: { buildingId: 1, building: { code: 'CG01' } } });
  db.invoice.findUniqueOrThrow.mockResolvedValue({ total: 5000000, contract: {
    buildingId: 1, tenantId: 2, room: { code: 'P203' }, tenant: { role: 'TENANT', email: null } } });
  db.building.findMany.mockResolvedValue([{ id: 1, managerId: 3, manager: { isActive: true } }]);
  db.user.findFirst.mockResolvedValue({ id: 1 });
  db.payment.create.mockResolvedValue({ id: 15 });
  moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService).useValue(db).overrideProvider(BANK_ADAPTER).useValue(sepayAdapter).compile();
  bank = moduleRef.get(BankService);
});
afterEach(async () => { await moduleRef?.close(); vi.unstubAllEnvs(); });

it('BANK-01: a wrong SePay secret returns 401 before accessing storage', async () => {
  await expect(bank.processWebhook(signed(event, 'wrong'))).rejects.toMatchObject({ status: 401 });
  expect(db.setting.findUnique).not.toHaveBeenCalled();
  expect(db.$transaction).not.toHaveBeenCalled();
});

it('BANK-02/03: an exact TT credit records one payment across a duplicate delivery', async () => {
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ matched: 1 });
  db.bankTransaction.create.mockRejectedValueOnce(new Error('duplicate provider ID'));
  db.bankTransaction.findUnique.mockResolvedValueOnce({ id: 12 });
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ duplicates: 1 });
  expect(db.payment.create).toHaveBeenCalledTimes(1);
  expect(db.payment.create.mock.calls[0][0].data).toMatchObject({ invoiceId: 1523, amount: 5000000, source: 'WEBHOOK' });
});

it.each(['wrong amount', 'unknown invoice', 'other account'])('BANK-04: %s stays unmatched', async reason => {
  if (reason === 'unknown invoice') db.invoice.findUnique.mockResolvedValueOnce(null);
  const body = { ...event };
  if (reason === 'wrong amount') body.transferAmount--;
  if (reason === 'other account') body.accountNumber = '1000000000';
  await expect(bank.processWebhook(signed(body))).resolves.toMatchObject({ received: 1, matched: 0 });
  expect(db.bankTransaction.create.mock.calls[0][0].data.status).toBe('UNMATCHED');
  expect(db.bankTransaction.update.mock.calls[0][0].data.note).toBeTruthy();
  expect(db.payment.create).not.toHaveBeenCalled();
});

const notices = () => db.notification.create.mock.calls.map(([{ data }]) => data);
const contract = { buildingId: 1, tenantId: 2, room: { code: 'P203' } };

it.each([[4_999_999, '4.999.999 đ'], [5_000_001, '5.000.001 đ']])('BANK-10: a transfer of %i for a 5.000.000 đ invoice tells the tenant, Boss and manager', async (transferAmount, amount) => {
  db.invoice.findUniqueOrThrow.mockResolvedValue({ total: 5000000, status: 'UNPAID', contract });
  await expect(bank.processWebhook(signed({ ...event, transferAmount }))).resolves.toMatchObject({ matched: 0 });
  const title = `Đã nhận ${amount}, không khớp hóa đơn TT1523`;
  expect(notices()).toEqual([
    { userId: 2, kind: 'PAYMENT_RECEIVED', title, link: '/thue/hoa-don/1523',
      body: 'Hóa đơn TT1523 là 5.000.000 đ. Hóa đơn chưa được thanh toán. Vui lòng không chuyển thêm và liên hệ quản lý.' },
    expect.objectContaining({ userId: 1, title: title + ' · Phòng P203', link: '/ql/giao-dich' }),
    expect.objectContaining({ userId: 3, title: title + ' · Phòng P203', link: '/ql/hoa-don/1523' }),
  ]);
});

it('BANK-10: a second transfer is announced once; a building without a manager gives Boss a single row', async () => {
  db.invoice.findUnique.mockResolvedValue({ total: 5000000, status: 'PAID', contract: { buildingId: 1, building: { code: 'CG01' } } });
  db.invoice.findUniqueOrThrow.mockResolvedValue({ total: 5000000, status: 'PAID', contract });
  db.building.findMany.mockResolvedValue([{ id: 1, managerId: null, manager: null }]);
  await bank.processWebhook(signed());
  db.bankTransaction.create.mockRejectedValueOnce(new Error('duplicate provider ID'));
  db.bankTransaction.findUnique.mockResolvedValueOnce({ id: 12 });
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ duplicates: 1 });
  expect(notices().map(n => n.userId)).toEqual([2, 1]);
  expect(notices()[0]).toMatchObject({ title: 'Nhận thêm 5.000.000 đ cho hóa đơn TT1523 đã thanh toán',
    body: 'Hóa đơn TT1523 đã được thanh toán trước đó. Vui lòng không chuyển thêm và liên hệ quản lý.' });
});

it.each(['no code', 'unknown invoice', 'other account', 'cancelled'])('BANK-10: %s sends no notice', async reason => {
  if (reason === 'unknown invoice') db.invoice.findUnique.mockResolvedValue(null);
  if (reason === 'cancelled') db.invoice.findUnique.mockResolvedValue({ total: 5000000, status: 'CANCELLED', contract: { buildingId: 1, building: { code: 'CG01' } } });
  const body = { ...event, ...(reason === 'no code' ? { content: 'tien phong' } : {}), ...(reason === 'other account' ? { accountNumber: '1000000000' } : {}) };
  await expect(bank.processWebhook(signed(body))).resolves.toMatchObject({ received: 1, matched: 0 });
  expect(db.notification.create).not.toHaveBeenCalled();
});

it('BANK-09: a building account matches its own invoice; a transfer to the global account remains unmatched', async () => {
  const local = '2020202020';
  db.buildingSetting.findUnique.mockResolvedValue({ value: { accountNo: local } });
  await expect(bank.processWebhook(signed({ ...event, accountNumber: local }))).resolves.toMatchObject({ matched: 1 });
  expect(db.payment.create).toHaveBeenCalledTimes(1);
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ received: 1, matched: 0 });
  expect(db.payment.create).toHaveBeenCalledTimes(1);
  expect(db.bankTransaction.update).toHaveBeenLastCalledWith({ where: { id: 12 }, data: {
    note: expect.stringContaining(`tòa CG01 nhận tại ${local}`),
  } });
});

it('BANK-09: locks global and building account settings before reading the effective receiving account', async () => {
  const trace: string[] = [];
  db.$queryRaw.mockImplementation(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    if (sql.includes('pg_advisory_xact_lock_shared') && values.includes('rooms.settings')) trace.push('global lock');
    if (sql.includes('pg_advisory_xact_lock_shared') && values.includes('building-settings:1')) trace.push('building lock');
    return await fixtureSettingQuery(db, strings, ...values) ?? [];
  });
  db.buildingSetting.findUnique.mockImplementation(async () => { trace.push('building read'); return null; });
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ matched: 1 });
  expect(trace).toEqual(['global lock', 'building lock', 'building read']);
});

it('BANK-09: an unknown invoice and account remains unmatched with a useful note', async () => {
  db.invoice.findUnique.mockResolvedValue(null);
  await expect(bank.processWebhook(signed({ ...event, accountNumber: 'unknown' }))).resolves.toMatchObject({ matched: 0 });
  expect(db.bankTransaction.update).toHaveBeenCalledWith({ where: { id: 12 }, data: {
    note: expect.stringContaining('không thuộc tài khoản nhận nào'),
  } });
  expect(db.payment.create).not.toHaveBeenCalled();
});

it('BANK-09: unmatched account classification uses the global account current inside the transaction', async () => {
  db.invoice.findUnique.mockResolvedValue(null);
  db.setting.findUnique.mockResolvedValueOnce({ value: { accountNo: '1111111111' } })
    .mockResolvedValueOnce({ value: { accountNo: event.accountNumber } });
  await expect(bank.processWebhook(signed())).resolves.toMatchObject({ received: 1, matched: 0 });
  const note = db.bankTransaction.update.mock.calls[0][0].data.note;
  expect(note).toBeTruthy();
  expect(note).not.toContain('không thuộc tài khoản nhận nào');
  expect(db.payment.create).not.toHaveBeenCalled();
});

it('BANK-07a: a building override does not replace the required global account for webhook readiness', async () => {
  db.setting.findUnique.mockResolvedValue(null);
  db.buildingSetting.findUnique.mockResolvedValue({ value: { accountNo: '2020202020' } });
  await expect(bank.processWebhook(signed())).rejects.toMatchObject({ status: 503 });
  expect(db.bankTransaction.create).not.toHaveBeenCalled();
});

it('BANK-01/02: debit skipped, failed persistence remains retryable', async () => {
  await expect(bank.processWebhook(signed({ ...event, transferType: 'out' }))).resolves.toMatchObject({ skipped: 1 });
  expect(db.bankTransaction.create).not.toHaveBeenCalled();
  db.$transaction.mockRejectedValueOnce(new Error('database unavailable'));
  db.bankTransaction.findUnique.mockResolvedValueOnce(null);
  await expect(bank.processWebhook(signed())).rejects.toThrow('database unavailable');
});

it('BANK-01: signed HTTP body receives a top-level SePay acknowledgement after storage', async () => {
  const app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app);
  await app.init();
  try {
    const req = signed();
    await request(app.getHttpServer()).post('/api/v1/webhooks/bank').set(req.headers).type('json')
      .send(req.rawBody.toString()).expect(200, { success: true });
    expect(db.payment.create).toHaveBeenCalledTimes(1);
  } finally { await app.close(); }
});
