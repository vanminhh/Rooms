import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { CreatePublicInquiryDto } from './public-inquiries.dto.js';
import { PublicInquiriesService } from './public-inquiries.service.js';

const input = {
  source: 'CONTACT', submissionKey: '0dacb65f-9c29-4095-8f89-d1eb1926ea25',
  customerName: 'Minh', phone: '0900000000', topic: 'rent',
} satisfies CreatePublicInquiryDto;
const boss = { id: 1, fullName: 'Boss' };
const manager = { id: 2, fullName: 'Manager', role: 'MANAGER', isActive: true };
const actor: AuthUser = { id: 2, role: 'MANAGER', buildingIds: [], mustChangePassword: false };

function fixture() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    setting: { findUnique: vi.fn().mockResolvedValue(null) },
    publicInquiry: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: 5, ...input, building: null }),
      findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }), findFirst: vi.fn().mockResolvedValue(null) },
    user: { findFirst: vi.fn().mockResolvedValue(boss), findUnique: vi.fn().mockResolvedValue(null) },
    building: { findFirst: vi.fn().mockResolvedValue({ id: 9, manager }) },
    teamThread: { findFirst: vi.fn().mockResolvedValue({ id: 7 }) },
    teamMessage: { create: vi.fn().mockResolvedValue({ id: 6, threadId: 7, kind: 'BOT', createdAt: new Date(), senderId: null }) },
  };
  let committed = false;
  const db = { ...tx, $transaction: vi.fn(async (work: ((conn: typeof tx) => Promise<unknown>) | Promise<unknown>[]) => {
    const result = Array.isArray(work) ? await Promise.all(work) : await work(tx);
    committed = true;
    return result;
  }) };
  const publish = vi.fn(() => expect(committed).toBe(true));
  return { tx, publish, service: new PublicInquiriesService(db as never, { publish } as never) };
}

describe('Public inquiry intake', () => {
  it('D-71: refuses a retry whose inquiry was deleted with its building', async () => {
    const { service, tx, publish } = fixture();
    tx.setting.findUnique.mockResolvedValueOnce({ key: 'deleted' });
    await expect(service.create(input, 'ip')).rejects.toMatchObject({ status: 409 });
    expect(tx.publicInquiry.create).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('D-71: refuses a code-only request after that code was reused', async () => {
    const { service, tx } = fixture();
    tx.setting.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ key: 'deleted-code' });
    await expect(service.create({ ...input, buildingCode: 'CG01' }, 'ip')).rejects.toMatchObject({ status: 409 });
    expect(tx.publicInquiry.create).not.toHaveBeenCalled();
  });

  it('D-71: checks a selected building by immutable ID and code', async () => {
    const { service, tx } = fixture();
    tx.building.findFirst.mockResolvedValueOnce(null);
    await expect(service.create({ ...input, buildingCode: 'CG01', buildingId: 9 }, 'ip')).rejects.toMatchObject({ status: 400 });
    expect(tx.building.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { code: 'CG01', isActive: true, id: 9 } }));
    expect(tx.publicInquiry.create).not.toHaveBeenCalled();
  });
  it('INQ-01: rejects spoofed recipients, malformed contact details, and NUL in a note', () => {
    const dto = plainToInstance(CreatePublicInquiryDto, { ...input, phone: '012', email: 'abc', recipientId: 7, message: 'hello\0' });
    expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).map(e => e.property).sort())
      .toEqual(['email', 'message', 'phone', 'recipientId']);
  });

  it.each([false, true])('INQ-01/03: a request goes to Boss and is acknowledged for account match=%s', async hasAccount => {
    const { service, tx, publish } = fixture();
    tx.user.findUnique.mockResolvedValue(hasAccount ? { id: 9 } : null);
    await expect(service.create(input, 'ip')).resolves.toEqual({ received: true });
    expect(tx.publicInquiry.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ buildingId: null, recipientId: 1 }) }));
    expect(tx.teamMessage.create).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledOnce();
  });

  it.each([[true, 2], [false, 1]] as const)('INQ-01/SCOPE-04: active manager=%s routes to account %s', async (isActive, recipientId) => {
    const { service, tx } = fixture();
    tx.building.findFirst.mockResolvedValue({ id: 9, manager: { ...manager, isActive } });
    await service.create({ ...input, source: 'QUICK_VIEWING', buildingCode: 'CG01' }, 'ip');
    expect(tx.publicInquiry.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ buildingId: 9, recipientId }) }));
  });

  it('INQ-01: quick viewing needs a building and an unknown building cannot silently fall back to Boss', async () => {
    const { service, tx } = fixture();
    await expect(service.create({ ...input, source: 'QUICK_VIEWING' }, 'ip')).rejects.toThrow('VALIDATION_FAILED');
    tx.building.findFirst.mockResolvedValue(null);
    await expect(service.create({ ...input, buildingCode: 'XX99' }, 'ip')).rejects.toThrow('VALIDATION_FAILED');
    expect(tx.publicInquiry.create).not.toHaveBeenCalled();
  });

  it('INQ-01: same submission is acknowledged once, a reused key with new data conflicts', async () => {
    const { service, tx, publish } = fixture();
    tx.publicInquiry.findUnique.mockResolvedValue({ ...input, email: null, message: null, building: null });
    await expect(service.create(input, 'ip')).resolves.toEqual({ received: true });
    await expect(service.create({ ...input, phone: '0900000001' }, 'ip')).rejects.toThrow('CONFLICT_STATE');
    expect(tx.publicInquiry.create).not.toHaveBeenCalled();
    expect(tx.user.findUnique).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('INQ-01: no acknowledgement or live event when the group write fails', async () => {
    const { service, tx, publish } = fixture();
    tx.teamMessage.create.mockRejectedValue(new Error('write failed'));
    await expect(service.create(input, 'ip')).rejects.toThrow('write failed');
    expect(publish).not.toHaveBeenCalled();
  });

  it('INQ-01: limits anonymous writes per IP', async () => {
    const { service, tx } = fixture();
    for (let i = 0; i < 5; i++) await service.create(input, 'ip');
    await expect(service.create(input, 'ip')).rejects.toThrow('TOO_MANY_REQUESTS');
    expect(tx.publicInquiry.create).toHaveBeenCalledTimes(5);
  });

  it('INQ-02: scopes manager queue and completion by assignee even without a building', async () => {
    const { service, tx } = fixture();
    await service.list(actor, { id: 5, mine: 'false' });
    expect(tx.publicInquiry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 5, recipientId: 2 }) }));
    await expect(service.handle(actor, 5)).rejects.toThrow('NOT_FOUND');
    expect(tx.publicInquiry.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5, recipientId: 2, status: 'PENDING' } }));
  });

  it.each([false, true])('INQ-02/04: selected building and personal queue (mine=%s) return matching rows and total', async mine => {
    const { service, tx } = fixture();
    const manager = { ...actor, buildingIds: [2, 3] };
    await service.list(manager, { buildingId: 2, status: 'PENDING', mine: mine ? 'true' : 'false' });
    const where = { recipientId: manager.id, status: 'PENDING', ...(mine
      ? { OR: [{ buildingId: 2 }, { buildingId: null }, { taskId: { not: null }, buildingId: { notIn: [2, 3] } }] }
      : { buildingId: 2 }) };
    expect(tx.publicInquiry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(tx.publicInquiry.count).toHaveBeenCalledWith({ where });
  });
});
