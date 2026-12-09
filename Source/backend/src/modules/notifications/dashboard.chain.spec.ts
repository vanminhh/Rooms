import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { DashboardService } from './dashboard.service.js';

// CHAT-24: the staff assistant reads the dashboard with wholeChain; GET /dashboard keeps SCOPE-04 (BOSS = buildings without an active manager).
const boss: AuthUser = { id: 1, role: 'BOSS', mustChangePassword: false, buildingIds: null };
const manager: AuthUser = { id: 2, role: 'MANAGER', mustChangePassword: false, buildingIds: [10] };
const WITHOUT_MANAGER = { OR: [{ managerId: null }, { manager: { isActive: false } }] };

function setup() {
  const prisma: any = {
    request: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
    publicInquiry: { count: vi.fn(async () => 0) },
    user: { findFirst: vi.fn(async () => ({ id: 1 })) },
    viewing: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
    roomPrice: { count: vi.fn(async () => 0) }, ratePlan: { count: vi.fn(async () => 0) },
    invoice: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
    contract: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
  };
  prisma.$transaction = vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(prisma));
  return { prisma, service: new DashboardService(prisma) };
}
// Every building filter the dashboard sent to the DB, from viewings, invoices, requests and contracts.
const buildingFilters = (prisma: any) => [
  ...prisma.viewing.findMany.mock.calls, ...prisma.viewing.count.mock.calls,
  ...prisma.invoice.count.mock.calls, ...prisma.request.count.mock.calls,
].map(([a]: any) => a.where.room?.building ?? a.where.contract?.building).filter(Boolean);

describe('Dashboard whole chain (CHAT-24, SCOPE-04)', () => {
  it.each([
    { actor: boss, buildingId: undefined, wholeChain: false, recipientId: boss.id },
    { actor: manager, buildingId: undefined, wholeChain: false, recipientId: manager.id },
    { actor: manager, buildingId: 10, wholeChain: true, recipientId: manager.id },
    { actor: boss, buildingId: 20, wholeChain: true, recipientId: undefined },
  ])('NOTI-06: pending public inquiries respect recipient $recipientId and building $buildingId; tenant links retain their own IDs', async ({ actor, buildingId, wholeChain, recipientId }) => {
    const { prisma, service } = setup();
    const item = { id: 5, contractId: 8, title: 'Repair', type: 'INCIDENT' };
    prisma.request.count.mockImplementation(async ({ where }: any) => where.status === 'PENDING' ? 2 : 0);
    prisma.request.findMany.mockImplementation(async ({ where }: any) => where.status === 'PENDING' ? [item] : []);
    prisma.publicInquiry.count.mockResolvedValue(3);
    const result = await service.get(actor, { buildingId }, wholeChain);
    expect(prisma.publicInquiry.count).toHaveBeenCalledWith({ where: { status: 'PENDING', buildingId, recipientId } });
    expect(result.pendingRequests).toEqual({ count: 5, items: [item], publicInquiryCount: 3 });
  });

  it('SCOPE-04: GET /dashboard for BOSS still keeps only buildings without an active manager', async () => {
    const { prisma, service } = setup();
    await service.get(boss, {});
    const filters = buildingFilters(prisma);
    expect(filters.length).toBeGreaterThan(0);
    for (const f of filters) expect(f).toMatchObject(WITHOUT_MANAGER);
  });

  it.each([boss, manager])('INQ-02/04: selected building includes personally assigned work outside the picker for $role', async actor => {
    const { prisma, service } = setup();
    await service.get(actor, { buildingId: 10 });
    const choices: unknown[] = [{ buildingId: 10 }, { buildingId: null }];
    if (actor.role === 'MANAGER') choices.push({ taskId: { not: null }, buildingId: { notIn: [10] } });
    expect(prisma.publicInquiry.count).toHaveBeenCalledWith({ where: {
      recipientId: actor.id, status: 'PENDING', OR: choices,
    } });
  });

  it('CHAT-24: with wholeChain BOSS gets every building (no manager filter); a building filter still applies', async () => {
    const { prisma, service } = setup();
    await service.get(boss, { buildingId: 20 }, true);
    const filters = buildingFilters(prisma);
    expect(filters.length).toBeGreaterThan(0);
    for (const f of filters) {
      expect(f).not.toHaveProperty('OR');
      expect(f.id).toBe(20);
    }
  });

  it('SCOPE-02: wholeChain never widens a MANAGER beyond their own active buildings', async () => {
    const { prisma, service } = setup();
    await service.get(manager, {}, true);
    const invoiceWhere = prisma.invoice.count.mock.calls[0][0].where;
    expect(invoiceWhere.contract.building).toMatchObject({ managerId: 2, isActive: true, manager: { isActive: true } });
  });
});
