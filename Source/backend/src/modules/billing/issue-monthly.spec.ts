import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { MeterBillingService } from '../meters/meter-billing.service.js';
import { issueMonthly } from './issue-monthly.js';
import { fixtureSettingQuery } from '../../../test/fixtures/setting-query.js';

const day = (s: string) => new Date(s + 'T00:00:00Z');
function fixture(mode: 'PER_PERSON' | 'PER_M3', withWater = false) {
  const point = (kind: string, id: number, value: number, opening: boolean) => ({
    kind, id, value, isOpening: opening, readOn: day(opening ? '2026-09-01' : '2026-09-30'),
    isMeterReplaced: false, oldMeterFinal: null, photoUrl: null,
  });
  const invoice = { id: 7, type: 'MONTHLY', status: 'DRAFT', periodNo: 1, periodStart: day('2026-09-01'), periodEnd: day('2026-09-30'),
    meterReadings: [point('ELECTRIC', 3, 115, false), ...(withWater ? [point('WATER', 4, 12, false)] : [])],
    contract: { id: 8, tenantId: 9, buildingId: 2, startDate: day('2026-09-01'), termMonths: 6,
      rent: 2000000, building: { waterMode: mode }, tenant: { email: 'test@example.test', emailVerifiedAt: new Date() },
      occupants: [{ moveInDate: day('2026-09-01'), moveOutDate: null }], services: [], vehicles: [] } };
  const db = {
    invoice: { findUniqueOrThrow: vi.fn().mockResolvedValue(invoice), findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(async ({ data }) => ({ id: 7, ...data })) },
    meterReading: { findMany: vi.fn().mockResolvedValue([point('ELECTRIC', 1, 100, true), point('WATER', 2, 10, true)]) },
    ratePlan: { findMany: vi.fn().mockResolvedValue(['ELECTRIC','WATER'].map(kind => ({ kind, tiers: [
      { tierNo: 1, upTo: null, unitPrice: kind === 'ELECTRIC' ? 2000 : 15000 }] }))) },
    setting: { findUnique: vi.fn().mockResolvedValue({ value: { bankBin: '970436', accountNo: '1234', accountName: 'ROOMS' } }) },
    buildingSetting: { findUnique: vi.fn().mockResolvedValue(null) },
    $queryRaw: vi.fn(async (sql: TemplateStringsArray, ...args: unknown[]) => await fixtureSettingQuery(db, sql, ...args) ?? []),
    notification: { create: vi.fn() }, invoiceLine: { deleteMany: vi.fn(), createMany: vi.fn() },
  };
  return { db, tx: db as unknown as Prisma.TransactionClient, invoice };
}
describe('BIL-07/08/09 monthly issue', () => {
  afterEach(() => vi.useRealTimers());
  it('BIL-07/CON-15: manual issue waits for a registration holding the contract lock and includes its charges', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(day('2026-10-01'));
    const { db, invoice } = fixture('PER_PERSON');
    invoice.contract.tenant.email = '';
    const waiting = Promise.withResolvers<void>();
    const registration = Promise.withResolvers<void>();
    const locks: string[] = [];
    const audit = { log: vi.fn() };
    const tx = {
      ...db,
      invoice: { ...db.invoice, findUnique: vi.fn(async () => ({ contract: { building: { managerId: 2, isActive: true } } })) },
      $queryRaw: vi.fn(async (query: TemplateStringsArray, ...args: unknown[]) => {
        const setting = await fixtureSettingQuery(db, query, ...args);
        if (setting) return setting;
        const sql = query.join('?');
        if (sql.includes('FOR UPDATE OF r')) locks.push('room');
        if (sql.includes('FOR UPDATE OF c')) {
          locks.push('contract');
          waiting.resolve();
          await registration.promise;
        }
        if (sql.includes('FROM invoices WHERE')) locks.push('invoice');
        return [{ id: 7 }];
      }),
    };
    const billing = new MeterBillingService({ $transaction: async (work: (value: typeof tx) => unknown) => work(tx) } as never,
      { send: vi.fn() } as never, audit as never);
    const issue = billing.issue({ id: 2, role: 'MANAGER', buildingIds: [2], mustChangePassword: false }, 7, '127.0.0.1');
    try {
      await Promise.race([waiting.promise, issue]);
      expect(locks).toEqual(['room', 'contract']);
      expect(db.invoice.findUniqueOrThrow).not.toHaveBeenCalled();
      const person = { id: 4, name: 'Rác', unit: 'PERSON' };
      const parking = { id: 5, name: 'Gửi xe máy', unit: 'VEHICLE' };
      Object.assign(invoice.contract, {
        occupants: [...invoice.contract.occupants, { moveInDate: day('2026-09-29'), moveOutDate: null }],
        services: [{ serviceId: person.id, service: person }],
        vehicles: [{ serviceId: parking.id, service: parking, registeredAt: day('2026-09-30'), removedAt: null }],
      });
      const baseRates = await db.ratePlan.findMany();
      db.ratePlan.findMany.mockResolvedValue([...baseRates,
        ...[[person.id, 30_000], [parking.id, 100_000]].map(([serviceId, unitPrice]) => ({
          kind: 'SERVICE', serviceId, tiers: [{ tierNo: 1, upTo: null, unitPrice }],
        })),
      ]);
    } finally {
      registration.resolve();
      await issue;
    }
    expect(locks).toEqual(['room', 'contract', 'invoice']);
    expect(db.invoiceLine.createMany).toHaveBeenCalledWith({ data: expect.arrayContaining([
      expect.objectContaining({ kind: 'WATER', quantity: 2, amount: 30_000 }),
      expect.objectContaining({ kind: 'SERVICE', quantity: 2, amount: 60_000 }),
      expect.objectContaining({ kind: 'PARKING', quantity: 1, amount: 100_000 }),
    ]) });
    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: 7 }, data: { status: 'UNPAID', issueDate: day('2026-10-01'), dueDate: day('2026-10-31'), total: 2_220_000 },
    });
    expect(audit.log).toHaveBeenCalledOnce();
  });
  it.each([['PER_PERSON', false, 2045000], ['PER_M3', true, 2060000]] as const)('BIL-07, BIL-08, MTR-06: issues %s with the required readings', async (mode, water, total) => {
    vi.useFakeTimers().setSystemTime(day('2026-10-11'));
    const { db, tx } = fixture(mode, water);
    const result = await issueMonthly(tx, 7);
    expect(db.invoice.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { status: 'UNPAID', issueDate: day('2026-10-11'), dueDate: day('2026-10-31'), total } });
    expect(result).toMatchObject({ status: 'UNPAID', mail: { to: 'test@example.test', text: expect.stringContaining('TT7') } });
    expect(db.notification.create).toHaveBeenCalledOnce();
    expect(db.invoiceLine.createMany).toHaveBeenCalledWith({ data: expect.arrayContaining([expect.objectContaining({
      kind: 'ELECTRIC', amount: 30000, meta: expect.objectContaining({ consumption: 15, opening: expect.objectContaining({ id: 1 }), closing: expect.objectContaining({ id: 3 }) }),
    })]) });
  });
  it('BLD-09/BIL-10: issued invoice mail uses the building account and falls back to no QR when no account exists', async () => {
    const local = fixture('PER_PERSON');
    local.db.buildingSetting.findUnique.mockResolvedValueOnce({ value: { bankBin: '970422', accountNo: '789456', accountName: 'TOA CAU GIAY' } });
    const issued = await issueMonthly(local.tx, 7);
    expect(issued).toMatchObject({ status: 'UNPAID', mail: { text: expect.stringContaining('970422-789456') } });
    expect(local.db.buildingSetting.findUnique).toHaveBeenCalledWith({
      where: { buildingId_key: { buildingId: 2, key: 'bank_account' } }, select: { value: true },
    });

    const missing = fixture('PER_PERSON');
    missing.db.setting.findUnique.mockResolvedValue(null as never);
    const withoutAccount = await issueMonthly(missing.tx, 7);
    expect(withoutAccount).toMatchObject({ status: 'UNPAID', mail: { to: 'test@example.test' } });
    if (withoutAccount.status !== 'UNPAID') throw new Error('Expected issued invoice');
    expect(withoutAccount.mail?.text).not.toContain('img.vietqr.io');
    expect(withoutAccount.mail?.text).not.toContain('VietQR');
    expect(missing.db.notification.create).toHaveBeenCalledOnce();
  });
  it.each(['PER_M3', 'PER_PERSON'] as const)('MTR-02/06: same-day water handover in %s excludes vacancy usage', async mode => {
    const { db, tx, invoice } = fixture(mode, true);
    const readOn = day('2026-09-30');
    invoice.periodStart = readOn;
    invoice.contract.startDate = readOn;
    const closing = invoice.meterReadings.find(r => r.kind === 'WATER')!;
    Object.assign(closing, { value: 110, readOn });
    const opening = { ...closing, id: 20, contractId: 8, invoiceId: null, value: 105, isOpening: true };
    const former = { ...opening, id: 19, contractId: 6, value: 100, isOpening: false };
    const stored = [former, opening, { ...closing, contractId: 8, invoiceId: 7 }];
    const electric = { ...opening, id: 21, kind: 'ELECTRIC', value: 100 };
    db.meterReading.findMany.mockImplementation(async ({ where }) =>
      [electric, ...stored].filter(r => r.contractId === where.contractId && r.invoiceId === where.invoiceId));
    await expect(issueMonthly(tx, 7)).resolves.toMatchObject({ status: 'UNPAID' });
    const water = db.invoiceLine.createMany.mock.calls[0][0].data.find((r: { kind: string }) => r.kind === 'WATER');
    expect(water).toMatchObject(mode === 'PER_M3'
      ? { quantity: 5, amount: 75000, meta: { opening: { id: 20 }, closing: { id: 4 } } }
      : { quantity: 1, amount: 15000 });
    expect(stored.map(r => [r.contractId, r.value])).toEqual([[6, 100], [8, 105], [8, 110]]);
  });
  it('MTR-05, BIL-08: waits for missing metered water and refuses manual issue', async () => {
    const { db, tx } = fixture('PER_M3');
    await expect(issueMonthly(tx, 7)).resolves.toEqual({ status: 'DRAFT', reason: 'MISSING_READINGS' });
    await expect(issueMonthly(tx, 7, true)).rejects.toThrow('CONFLICT_STATE');
    expect(db.notification.create).not.toHaveBeenCalled();
  });
});
it.each([false, true])('BIL-08: issues September after its deadline (manual=%s)', async manual => {
  vi.useFakeTimers().setSystemTime(day('2026-11-02'));
  try {
    const { db, tx } = fixture('PER_PERSON');
    expect(await issueMonthly(tx, 7, manual)).toMatchObject({ status: 'UNPAID' });
    expect(db.invoice.update).toHaveBeenCalledWith({ where: { id: 7 }, data: expect.objectContaining({
      issueDate: day('2026-11-02'), dueDate: day('2026-10-31'), status: 'UNPAID',
    }) });
  } finally { vi.useRealTimers(); }
});

describe('MTR-08 (A-04, D-44): abnormal consumption keeps the draft for review', () => {
  const past = (...used: number[]) => used.map((consumption, i) => ({ periodNo: i - used.length + 1, meterReadings: [],
    lines: [{ kind: 'ELECTRIC', meta: { consumption } }] }));

  it('MTR-08: 15 kWh after 5, 5, 5 (more than twice the average) stays DRAFT with the flag; issuing by hand approves it', async () => {
    const { db, tx } = fixture('PER_PERSON');
    db.invoice.findMany.mockResolvedValue(past(5, 5, 5));
    await expect(issueMonthly(tx, 7)).resolves.toEqual({ status: 'DRAFT', reason: 'ABNORMAL_CONSUMPTION' });
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(db.invoiceLine.createMany).toHaveBeenCalledWith({ data: expect.arrayContaining([expect.objectContaining({
      kind: 'ELECTRIC', meta: expect.objectContaining({ reviewRequired: true }) })]) });
    await expect(issueMonthly(tx, 7, true)).resolves.toMatchObject({ status: 'UNPAID' });
  });

  it('MTR-08: exactly twice the average (15 after 7, 8, 7.5 avg) is not abnormal; fewer than 3 periods is never checked', async () => {
    for (const history of [past(7, 8, 7.5), past(1, 1)]) {
      const { db, tx } = fixture('PER_PERSON');
      db.invoice.findMany.mockResolvedValue(history);
      await expect(issueMonthly(tx, 7)).resolves.toMatchObject({ status: 'UNPAID' });
    }
  });
});
