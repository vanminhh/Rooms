import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ServiceInquiriesService } from './service-inquiries.service.js';
import { CreateServiceInquiryDto } from './service-inquiries.dto.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';

const input = { serviceKey: 'cleaning', customerName: 'Nguyen An', phone: '0900000004', buildingCode: 'CG01', roomCode: '203', note: 'Please call to arrange cleaning' };
const manager: AuthUser = { id: 2, role: 'MANAGER', buildingIds: [1], mustChangePassword: false };

function fixture() {
  const inquiry = { id: 7, status: 'NEW' };
  const tx = {
    $queryRaw: vi.fn(async () => []),
    contract: { findFirst: vi.fn(async () => ({ id: 9, buildingId: 1, roomId: 3, room: { code: '203' } })) },
    building: { findMany: vi.fn(async () => [{ id: 1 }]) },
    serviceInquiry: {
      create: vi.fn(async () => ({ id: 7 })), findFirst: vi.fn(async () => inquiry),
      updateMany: vi.fn(async () => ({ count: 1 })), findFirstOrThrow: vi.fn(async () => ({ ...inquiry, status: 'CONTACTED' })),
      findMany: vi.fn(async () => [inquiry]), count: vi.fn(async () => 1),
    },
  };
  const transaction = vi.fn(async (run: unknown) => typeof run === 'function' ? run(tx) : Promise.all(run as Promise<unknown>[]));
  const db = { ...tx, $transaction: transaction };
  const audit = { log: vi.fn() };
  return { tx, db, audit, service: new ServiceInquiriesService(db as never, audit as never) };
}

describe('SVC-01/05 complete resident inquiry validation', () => {
  it.each(['serviceKey', 'customerName', 'phone', 'buildingCode', 'roomCode', 'note'])('SVC-01: %s is mandatory', field => {
    const dto = plainToInstance(CreateServiceInquiryDto, { ...input, [field]: '' });
    expect(validateSync(dto).map(error => error.property)).toContain(field);
  });
  it.each(['123', '+84900000004', '090000000x'])('SVC-01: rejects malformed phone %s', phone => {
    expect(validateSync(plainToInstance(CreateServiceInquiryDto, { ...input, phone })).some(error => error.property === 'phone')).toBe(true);
  });
  it('SVC-01: trims fields and normalizes room/building codes', () => {
    const dto = plainToInstance(CreateServiceInquiryDto, { ...input, buildingCode: ' cg01 ', roomCode: ' a203 ', note: ' Please call ' });
    expect(validateSync(dto)).toHaveLength(0);
    expect(dto).toMatchObject({ buildingCode: 'CG01', roomCode: 'A203', note: 'Please call' });
  });
  it('SVC-01: rejects an unknown service and a whitespace-only note', () => {
    const errors = validateSync(plainToInstance(CreateServiceInquiryDto, { ...input, serviceKey: 'other', note: '  ' }));
    expect(errors.map(error => error.property)).toEqual(expect.arrayContaining(['serviceKey', 'note']));
  });
});

it('SVC-01/02: checks the selected building, room and ACTIVE signer/current roommate, then stores a scoped request', async () => {
  const { service, tx } = fixture();
  expect(await service.create(input, 'resident-ip')).toEqual({ received: true, reference: 7 });
  const lookup = tx.contract.findFirst.mock.calls[0][0];
  expect(lookup.where).toMatchObject({ status: 'ACTIVE', building: { code: 'CG01', isActive: true }, room: { code: { equals: '203' }, isActive: true } });
  expect(lookup.where.OR[0]).toEqual({ tenant: { phone: '0900000004' } });
  expect(lookup.where.OR[1]).toMatchObject({ occupants: { some: { phone: '0900000004', moveInDate: { lte: expect.any(Date) }, OR: [{ moveOutDate: null }, { moveOutDate: { gt: expect.any(Date) } }] } } });
  expect(tx.serviceInquiry.create).toHaveBeenCalledWith({ data: {
    contractId: 9, buildingId: 1, roomLabel: '203', serviceKey: 'cleaning', customerName: 'Nguyen An', phone: '0900000004', note: input.note,
  }, select: { id: true } });
});

it('SVC-01: one mismatch response is returned without storing or disclosing resident data', async () => {
  const { service, tx } = fixture();
  tx.contract.findFirst.mockResolvedValue(null as never);
  await expect(service.create(input, 'other-ip')).rejects.toThrow('SERVICE_ROOM_PHONE_MISMATCH');
  expect(tx.serviceInquiry.create).not.toHaveBeenCalled();
});

it('SVC-02/05: persistence failure does not return a success acknowledgement', async () => {
  const { service, tx } = fixture();
  tx.serviceInquiry.create.mockRejectedValue(new Error('storage unavailable'));
  await expect(service.create(input, 'resident-ip')).rejects.toThrow('storage unavailable');
});

it('SVC-01: rechecks residency after room/contract locks and refuses a concurrent move-out or roommate change', async () => {
  const { service, tx } = fixture();
  tx.contract.findFirst.mockResolvedValueOnce({ id: 9, buildingId: 1, roomId: 3, room: { code: '203' } }).mockResolvedValueOnce(null as never);
  await expect(service.create(input, 'resident-ip')).rejects.toThrow('SERVICE_ROOM_PHONE_MISMATCH');
  const statements = tx.$queryRaw.mock.calls.map(([sql]) => sql.join('?'));
  expect(statements[1]).toBe('SELECT id FROM rooms WHERE id = ? FOR UPDATE');
  expect(statements[2]).toBe('SELECT id FROM contracts WHERE id = ? FOR UPDATE');
  expect(tx.contract.findFirst).toHaveBeenCalledTimes(2);
  expect(tx.serviceInquiry.create).not.toHaveBeenCalled();
});

it('SVC-06: public attempts are bounded per IP and another IP still works', async () => {
  const { service } = fixture();
  for (let attempt = 0; attempt < 5; attempt++) await service.create(input, 'ip-one');
  await expect(service.create(input, 'ip-one')).rejects.toThrow('TOO_MANY_REQUESTS');
  expect(await service.create(input, 'ip-two')).toHaveProperty('received', true);
});

it('SVC-03: manager list intersects a requested building with freshly resolved scope', async () => {
  const { service, tx } = fixture();
  const result = await service.list(manager, { buildingId: 2, page: 1 });
  expect(tx.building.findMany).toHaveBeenCalledWith({ where: { managerId: 2, isActive: true }, select: { id: true } });
  expect(tx.serviceInquiry.findMany.mock.calls[0][0].where).toEqual({ buildingId: { in: [1] }, status: undefined, AND: { buildingId: 2 } });
  expect(result.meta).toEqual({ page: 1, limit: 20, total: 1 });
});

it('SVC-03: Boss can see all buildings, including buildings without a manager', async () => {
  const { service, tx } = fixture();
  await service.list({ ...manager, id: 1, role: 'BOSS', buildingIds: null }, {});
  expect(tx.serviceInquiry.findMany.mock.calls[0][0].where).not.toHaveProperty('buildingId');
});

it('SVC-03/04: out-of-scope updates are hidden and cannot write', async () => {
  const { service, tx } = fixture();
  tx.building.findMany.mockResolvedValue([{ id: 3 }]);
  tx.serviceInquiry.findFirst.mockResolvedValue(null as never);
  await expect(service.update(manager, 7, { expectedStatus: 'NEW', status: 'CONTACTED' }, 'ip')).rejects.toThrow('NOT_FOUND');
  expect(tx.serviceInquiry.findFirst.mock.calls[0][0].where).toEqual({ id: 7, buildingId: { in: [3] } });
  expect(tx.serviceInquiry.updateMany).not.toHaveBeenCalled();
});

it('SVC-04: recording contact uses a conditional update, actor, timestamp and audit', async () => {
  const { service, tx, audit } = fixture();
  await service.update(manager, 7, { expectedStatus: 'NEW', status: 'CONTACTED' }, 'ip');
  expect(tx.serviceInquiry.updateMany).toHaveBeenCalledWith({ where: { id: 7, buildingId: { in: [1] }, status: 'NEW' }, data: { status: 'CONTACTED', handledById: 2, contactedAt: expect.any(Date) } });
  expect(audit.log).toHaveBeenCalledWith(2, 'service_inquiry.update', 'service_inquiry', 7, { status: 'NEW' }, { status: 'CONTACTED' }, 'ip', tx);
});

it.each([
  ['NEW', 'NEW', 'DONE'], ['CONTACTED', 'NEW', 'CONTACTED'], ['DONE', 'DONE', 'CONTACTED'],
])('SVC-04: refuses stale/invalid transition %s / %s to %s', async (current, expectedStatus, status) => {
  const { service, tx } = fixture();
  tx.serviceInquiry.findFirst.mockResolvedValue({ id: 7, status: current });
  await expect(service.update(manager, 7, { expectedStatus, status } as never, 'ip')).rejects.toThrow('CONFLICT_STATE');
  expect(tx.serviceInquiry.updateMany).not.toHaveBeenCalled();
});

it('SVC-04: a concurrent update fails without recording an audit event', async () => {
  const { service, tx, audit } = fixture();
  tx.serviceInquiry.updateMany.mockResolvedValue({ count: 0 });
  await expect(service.update(manager, 7, { expectedStatus: 'NEW', status: 'CONTACTED' }, 'ip')).rejects.toThrow('CONFLICT_STATE');
  expect(audit.log).not.toHaveBeenCalled();
});

it('SVC-04: a contacted inquiry can be completed', async () => {
  const { service, tx } = fixture();
  tx.serviceInquiry.findFirst.mockResolvedValue({ id: 7, status: 'CONTACTED' });
  await service.update(manager, 7, { expectedStatus: 'CONTACTED', status: 'DONE' }, 'ip');
  expect(tx.serviceInquiry.updateMany.mock.calls[0][0].data).toEqual({ status: 'DONE', handledById: 2, completedAt: expect.any(Date) });
});
