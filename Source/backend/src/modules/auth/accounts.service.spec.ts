import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccountsService } from './accounts.service.js';

// D-52, ACC-01..ACC-03. Expected values come from docs/spec/10-auth.md ACC-01..ACC-03 and 00-overview D-52, not from the
// code under test. The database is the outside edge: a fake that records the query and answers from rows.
const boss = { id: 1, role: 'BOSS', buildingIds: null, mustChangePassword: false } as any;
const manager = { id: 2, role: 'MANAGER', buildingIds: [1], mustChangePassword: false } as any;

const base = {
  role: 'GUEST', email: null, emailVerifiedAt: null, isActive: true, mustChangePassword: false, locale: 'vi',
  contactPhone: null, zaloUrl: null, facebookUrl: null, lastLoginAt: null, googleSub: null, googleEmail: null, gender: null, dateOfBirth: null,
  createdAt: new Date('2026-11-01T00:00:00Z'), managedBuildings: [], contracts: [], _count: { viewingsOwned: 0 },
};
const detailRow = (extra: object) => ({ id: 37, phone: '0912345678', fullName: 'Khách Một', passwordHash: 'argon2-hash', ...base, ...extra });

function setup(rows: object[] = [], total = rows.length, detail: object | null = null) {
  const prisma = {
    user: {
      findMany: vi.fn(async () => rows),
      count: vi.fn(async () => total),
      findUnique: vi.fn(async () => detail),
    },
  };
  return { prisma, service: new AccountsService(prisma as any, {} as any, {} as any) };
}

describe('ACC-01: Boss only', () => {
  it('ACC-01: a manager gets FORBIDDEN for the list and the detail, and nothing is read', async () => {
    const { prisma, service } = setup();
    await expect(service.list(manager, {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.detail(manager, 37)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('ACC-02 / ACC-03: the list', () => {
  const listRow = (extra: object) => ({ role: 'GUEST', managedBuildings: [], contracts: [], ...extra });

  it('ACC-02 / ACC-12: each row is exactly id, phone, email, emailVerified, fullName, place; the meta keeps page, limit and total', async () => {
    const { prisma, service } = setup([
      listRow({ id: 5, phone: '0912345678', email: 'a@example.com', emailVerifiedAt: new Date(), fullName: 'An' }),
      listRow({ id: 6, phone: '0912345679', email: null, emailVerifiedAt: null, fullName: 'Bình' }),
    ], 42);
    const result = await service.list(boss, { page: 2, limit: 2 });
    expect(result.data).toEqual([
      { id: 5, phone: '0912345678', email: 'a@example.com', emailVerified: true, fullName: 'An', place: null },
      { id: 6, phone: '0912345679', email: null, emailVerified: false, fullName: 'Bình', place: null },
    ]);
    expect(result.meta).toEqual({ page: 2, limit: 2, total: 42 });
    const args = (prisma.user.findMany.mock.calls[0] as any[])[0];
    expect(args.select).toEqual({
      id: true, phone: true, email: true, emailVerifiedAt: true, fullName: true, role: true,
      managedBuildings: { select: { code: true }, orderBy: { code: 'asc' } },
      contracts: {
        where: { status: { in: ['HOLD', 'ACTIVE'] } },
        select: { building: { select: { code: true } }, room: { select: { code: true } } },
        orderBy: { id: 'desc' },
      },
    });
    expect(args).toMatchObject({ skip: 2, take: 2 });
  });

  it('ACC-12: a manager shows its building codes, a tenant building · room of each open contract, anyone else null', async () => {
    const contract = (b: string, r: string) => ({ building: { code: b }, room: { code: r } });
    const { service } = setup([
      listRow({ id: 1, role: 'MANAGER', managedBuildings: [{ code: 'A1' }, { code: 'B2' }] }),
      listRow({ id: 2, role: 'TENANT', contracts: [contract('A1', '101')] }),
      listRow({ id: 3, role: 'TENANT', contracts: [contract('B2', '202'), contract('A1', '101')] }),
      listRow({ id: 4, role: 'TENANT' }), // only ended or cancelled contracts: the select left them out (OQ-6)
      listRow({ id: 5, role: 'MANAGER' }),
      listRow({ id: 6, role: 'BOSS' }),
      listRow({ id: 7, role: 'GUEST' }),
    ]);
    const result = await service.list(boss, {});
    expect(result.data.map(r => r.place)).toEqual(['A1, B2', 'A1 · 101', 'B2 · 202, A1 · 101', null, null, null, null]);
  });

  it('ACC-12: the building filter keeps its managers and open-contract tenants, together with the other filters', async () => {
    const { prisma, service } = setup();
    await service.list(boss, { buildingId: 3, q: 'An', role: 'TENANT', state: 'ACTIVE' });
    const where = (prisma.user.findMany.mock.calls[0] as any[])[0].where;
    expect(where).toEqual({
      isActive: true, passwordHash: { not: '!deleted-account' }, role: 'TENANT',
      OR: [
        { phone: { contains: 'An' } },
        { email: { contains: 'An', mode: 'insensitive' } },
        { fullName: { contains: 'An', mode: 'insensitive' } },
      ],
      AND: [{ OR: [
        { managedBuildings: { some: { id: 3 } } },
        { contracts: { some: { buildingId: 3, status: { in: ['HOLD', 'ACTIVE'] } } } },
      ] }],
    });
    expect((prisma.user.count.mock.calls[0] as any[])[0].where).toEqual(where);
  });

  it('ACC-03: without a state filter deleted accounts are left out; "Đã xóa" shows only them', async () => {
    const { prisma, service } = setup();
    await service.list(boss, {});
    await service.list(boss, { state: 'DELETED' });
    await service.list(boss, { state: 'ACTIVE' });
    await service.list(boss, { state: 'LOCKED' });
    const wheres = prisma.user.findMany.mock.calls.map((c: any[]) => c[0].where);
    expect(wheres[0]).toEqual({ passwordHash: { not: '!deleted-account' } });
    expect(wheres[1]).toEqual({ passwordHash: '!deleted-account' });
    expect(wheres[2]).toEqual({ isActive: true, passwordHash: { not: '!deleted-account' } });
    expect(wheres[3]).toEqual({ isActive: false, passwordHash: { not: '!deleted-account' } });
    // The count uses the same filter as the page.
    expect(prisma.user.count.mock.calls.map((c: any[]) => c[0].where)).toEqual(wheres);
  });

  it('ACC-03: one search box matches phone, email or name (part, case-insensitive), trimmed, with the role filter', async () => {
    const { prisma, service } = setup();
    await service.list(boss, { q: '  Ngọc ', role: 'TENANT' });
    expect((prisma.user.findMany.mock.calls[0] as any[])[0].where).toEqual({
      passwordHash: { not: '!deleted-account' },
      role: 'TENANT',
      OR: [
        { phone: { contains: 'Ngọc' } },
        { email: { contains: 'Ngọc', mode: 'insensitive' } },
        { fullName: { contains: 'Ngọc', mode: 'insensitive' } },
      ],
    });
  });

  it('ACC-03: %, _ and \\ are searched literally, and a blank search is no search', async () => {
    const { prisma, service } = setup();
    await service.list(boss, { q: '50%_a\\b' });
    await service.list(boss, { q: '   ' });
    const [first, second] = prisma.user.findMany.mock.calls.map((c: any[]) => c[0].where);
    expect(first.OR[0]).toEqual({ phone: { contains: '50\\%\\_a\\\\b' } });
    expect(second).toEqual({ passwordHash: { not: '!deleted-account' } });
  });

  it('ACC-03: newest first by default; name order keeps a stable tie-break', async () => {
    const { prisma, service } = setup();
    await service.list(boss, {});
    await service.list(boss, { sort: 'fullName' });
    const orders = prisma.user.findMany.mock.calls.map((c: any[]) => c[0].orderBy);
    expect(orders[0]).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(orders[1]).toEqual([{ fullName: 'asc' }, { id: 'asc' }]);
  });
});

describe('ACC-02: the detail', () => {
  const DETAIL_KEYS = [
    'buildings', 'canDelete', 'canEdit', 'canLock', 'canResetPassword', 'contactPhone', 'contracts', 'createdAt', 'dateOfBirth', 'email',
    'emailVerified', 'facebookUrl', 'fullName', 'gender', 'googleEmail', 'googleLinked', 'id', 'isActive', 'isDeleted', 'lastLoginAt',
    'locale', 'loginMethod', 'mustChangePassword', 'phone', 'role', 'viewingCount', 'zaloUrl',
  ];

  it('ACC-02: exactly the allowed keys; never the password hash or google_sub', async () => {
    const { service } = setup([], 0, detailRow({ googleSub: 'g-secret-sub', googleEmail: 'khach@gmail.com' }));
    const view = await service.detail(boss, 37);
    expect(Object.keys(view).sort()).toEqual(DETAIL_KEYS);
    expect(JSON.stringify(view)).not.toContain('argon2-hash');
    expect(JSON.stringify(view)).not.toContain('g-secret-sub');
    expect(view).toMatchObject({ googleLinked: true, googleEmail: 'khach@gmail.com', createdAt: '2026-11-01T00:00:00.000Z' });
  });

  it('ACC-02 / D-51 / CON-07 / AUTH-22: the login method follows the account kind', async () => {
    for (const [hash, method] of [
      ['argon2-hash', 'PASSWORD'], ['!google-only-account', 'GOOGLE_ONLY'],
      ['!pending-contract-tenant', 'PENDING_TENANT'], ['!deleted-account', 'DELETED'],
    ]) {
      const { service } = setup([], 0, detailRow({ passwordHash: hash }));
      expect((await service.detail(boss, 37)).loginMethod).toBe(method);
    }
  });

  it('ACC-02: a tenant shows its contracts with building and room; a manager its buildings; a guest its viewing count', async () => {
    const { service } = setup([], 0, detailRow({
      role: 'TENANT',
      contracts: [{ id: 9, code: 'HD000009', status: 'ACTIVE', building: { name: 'Tòa Cầu Giấy' }, room: { code: 'P301' } }],
      _count: { viewingsOwned: 3 },
    }));
    const view = await service.detail(boss, 37);
    expect(view.contracts).toEqual([{ id: 9, code: 'HD000009', status: 'ACTIVE', buildingName: 'Tòa Cầu Giấy', roomCode: 'P301' }]);
    expect(view.viewingCount).toBe(3);
  });

  it('ACC-04..ACC-07: which actions the page offers', async () => {
    const flags = async (extra: object) => {
      const { service } = setup([], 0, detailRow(extra));
      const v = await service.detail(boss, 37);
      return [v.canEdit, v.canLock, v.canDelete, v.canResetPassword];
    };
    expect(await flags({})).toEqual([true, true, true, true]); // a guest with a password
    expect(await flags({ role: 'BOSS' })).toEqual([false, false, false, false]); // the Boss account is view only
    expect(await flags({ passwordHash: '!deleted-account', isActive: false })).toEqual([false, false, false, false]);
    expect(await flags({ passwordHash: '!google-only-account' })).toEqual([true, true, true, false]); // ACC-07, D-51
    expect(await flags({ role: 'TENANT', passwordHash: '!pending-contract-tenant',
      contracts: [{ id: 1, code: 'HD1', status: 'HOLD', building: { name: 'B' }, room: { code: 'R' } }] }))
      .toEqual([true, true, false, false]); // ACC-06 contract, ACC-07 A-23
    expect(await flags({ role: 'MANAGER', managedBuildings: [{ id: 1, code: 'CG01', name: 'Tòa', isActive: true }] }))
      .toEqual([true, true, false, true]); // ACC-06: a manager still assigned to a building
  });

  it('ACC-02: an unknown id is NOT_FOUND', async () => {
    const { service } = setup([], 0, null);
    await expect(service.detail(boss, 999)).rejects.toBeInstanceOf(NotFoundException);
  });
});
