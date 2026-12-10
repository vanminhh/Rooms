import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccountsService } from './accounts.service.js';

// D-52, ACC-04, ACC-05, ACC-09 (owner 30/11/2026). Expected values come from docs/spec/10-auth.md ACC-04/05/09,
// AUTH-02, AUTH-08, AUTH-T3 and 00-overview A-33/A-35, not from the code under test.
// Outside edges faked: the database (rows in maps, the transaction runs the callback), the audit sink and the mail/OTP edge.
const boss = { id: 1, role: 'BOSS', buildingIds: null, mustChangePassword: false } as any;

const account = (extra: object = {}) => ({
  id: 37, role: 'GUEST', phone: '0912345678', fullName: 'Khách Một', email: 'khach@example.com',
  emailVerifiedAt: new Date('2026-11-01T00:00:00Z'), passwordHash: 'argon2-hash', isActive: true, mustChangePassword: false,
  locale: 'vi', contactPhone: null, zaloUrl: null, facebookUrl: null, lastLoginAt: null, googleSub: null, googleEmail: null,
  gender: null, dateOfBirth: null, createdAt: new Date('2026-11-01T00:00:00Z'), ...extra,
});

function setup(row: any, opts: { uniqueOn?: string } = {}) {
  const sessions = [{ userId: 37, revokedAt: null as Date | null }, { userId: 99, revokedAt: null as Date | null }];
  const links = [{ userId: 37, usedAt: null as Date | null }];
  const order: string[] = [];
  const tx: any = {
    $queryRaw: vi.fn(async (sql: TemplateStringsArray) => { order.push(sql.join('?').includes('FOR UPDATE') ? 'row' : 'viewing-map'); return []; }),
    user: {
      findUnique: vi.fn(async () => (row ? { ...row } : null)),
      update: vi.fn(async ({ data }: any) => {
        if (opts.uniqueOn && opts.uniqueOn in data) {
          throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'fake', meta: { target: [opts.uniqueOn] } });
        }
        Object.assign(row, data); return row;
      }),
    },
    session: { updateMany: vi.fn(async ({ where, data }: any) => { for (const s of sessions) if (s.userId === where.userId && s.revokedAt === null) s.revokedAt = data.revokedAt; return { count: 1 }; }) },
    passwordResetToken: { updateMany: vi.fn(async ({ where, data }: any) => { for (const l of links) if (l.userId === where.userId && l.usedAt === null) l.usedAt = data.usedAt; return { count: 1 }; }) },
  };
  const prisma: any = {
    $transaction: vi.fn(async (work: any) => work(tx)),
    user: {
      // detail() after the change reads the row with its relations.
      findUnique: vi.fn(async () => (row ? { ...row, managedBuildings: [], contracts: [], _count: { viewingsOwned: 0 } } : null)),
    },
  };
  const audit = { log: vi.fn(async () => undefined) };
  const otp = {
    lock: vi.fn(async (_tx: unknown, key: string) => { order.push(key); }),
    send: vi.fn(async () => undefined),
  };
  return { row, tx, prisma, audit, otp, sessions, links, order, service: new AccountsService(prisma, audit as any, otp as any) };
}
const settle = () => new Promise(r => setTimeout(r, 0));

describe('ACC-17 manual email verification', () => {
  it('AUTH-07 / ACC-17: changing an email invalidates previously issued reset links', async () => {
    const t = setup(account({ role: 'TENANT' }));
    await t.service.update(boss, 37, { email: 'new@example.com' });
    expect(t.links[0].usedAt).toBeInstanceOf(Date);
    expect(t.row.emailVerifiedAt).toBeNull();
  });

  it('AUTH-07 / ACC-17: revoking verification invalidates reset links', async () => {
    const t = setup(account({ role: 'MANAGER' }));
    await t.service.update(boss, 37, { expectedEmail: t.row.email, emailVerified: false });
    expect(t.links[0].usedAt).toBeInstanceOf(Date);
  });

  it('AUTH-07 / ACC-17: verifying an email also invalidates older reset links', async () => {
    const t = setup(account({ role: 'MANAGER', emailVerifiedAt: null }));
    await t.service.update(boss, 37, { expectedEmail: t.row.email, emailVerified: true });
    expect(t.links[0].usedAt).toBeInstanceOf(Date);
  });

  it.each(['TENANT', 'MANAGER'])('Boss can verify a replacement email for %s in the same save', async role => {
    const t = setup(account({ role }));
    const view = await t.service.update(boss, 37, { expectedEmail: t.row.email, email: 'new@example.com', emailVerified: true });
    expect(view).toMatchObject({ email: 'new@example.com', emailVerified: true });
    expect(t.otp.send).not.toHaveBeenCalled();
  });

  it('refuses manual guest verification, a stale address, and verifying an empty address', async () => {
    for (const [role, email, expectedEmail] of [
      ['GUEST', 'guest@example.com', 'guest@example.com'], ['TENANT', 'new@example.com', 'old@example.com'], ['MANAGER', null, null],
    ]) {
      const t = setup(account({ role, email }));
      await expect(t.service.update(boss, 37, { expectedEmail, emailVerified: true })).rejects.toThrow();
      expect(t.tx.user.update).not.toHaveBeenCalled();
    }
  });

  const manager = { ...boss, id: 2, role: 'MANAGER' };
  it('AUTH-07 / ACC-17: a manager revoking tenant verification invalidates reset links', async () => {
    const t = setup(account({ role: 'TENANT' }));
    t.tx.$queryRaw.mockResolvedValue([{ id: 10 }]);
    await t.service.tenantVerification(manager, 37, { expectedEmail: t.row.email, emailVerified: false });
    expect(t.links[0].usedAt).toBeInstanceOf(Date);
  });

  it.each(['GUEST', 'MANAGER', 'BOSS'])('denies manager changes for target role %s even with a matching contract', async role => {
    const t = setup(account({ role }));
    t.tx.$queryRaw.mockResolvedValue([{ id: 10 }]);
    await expect(t.service.tenantVerification(manager, 37, { expectedEmail: t.row.email, emailVerified: true }))
      .rejects.toThrow(ForbiddenException);
    expect(t.tx.user.update).not.toHaveBeenCalled();
  });

  it('requires an active contract at a building assigned to the acting manager', async () => {
    const t = setup(account({ role: 'TENANT' }));
    await expect(t.service.tenantVerification(manager, 37)).rejects.toThrow(ForbiddenException);
    const [sql, tenantId, managerId] = t.tx.$queryRaw.mock.calls[0];
    expect(sql.join('?')).toMatch(/c\.tenant_id = \? AND c\.status = 'ACTIVE' AND b\.manager_id = \? AND b\.is_active/);
    expect([tenantId, managerId]).toEqual([37, 2]);
    expect(t.tx.user.findUnique).not.toHaveBeenCalled();
  });

  it('an in-scope manager can revoke verification; repeating it writes no second audit', async () => {
    const t = setup(account({ role: 'TENANT' }));
    t.tx.$queryRaw.mockResolvedValue([{ id: 10 }]);
    const dto = { emailVerified: false, expectedEmail: t.row.email };
    for (let i = 0; i < 2; i++) {
      expect(await t.service.tenantVerification(manager, 37, dto)).toEqual({ email: t.row.email, emailVerified: false });
    }
    expect(t.tx.user.update).toHaveBeenCalledTimes(1);
    expect(t.audit.log).toHaveBeenCalledWith(2, 'user.update', 'user', 37,
      { emailVerified: true }, { emailVerified: false }, undefined, t.tx);
  });
});

describe('ACC-04: edit name, phone, email', () => {
  it('ACC-04 / ACC-09: name and phone change; audit user.update keeps old → new values of the changed fields only', async () => {
    const t = setup(account());
    const view = await t.service.update(boss, 37, { fullName: '  Khách Mới ', phone: '0987654321', email: 'khach@example.com' }, '10.0.0.1');
    expect(t.row).toMatchObject({ fullName: 'Khách Mới', phone: '0987654321', email: 'khach@example.com' });
    expect(t.row.emailVerifiedAt).toBeInstanceOf(Date); // the same email is no change
    expect(t.audit.log).toHaveBeenCalledTimes(1);
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.update', 'user', 37,
      { fullName: 'Khách Một', phone: '0912345678' }, { fullName: 'Khách Mới', phone: '0987654321' }, '10.0.0.1', t.tx);
    expect(view).toMatchObject({ id: 37, fullName: 'Khách Mới', phone: '0987654321' });
    expect(t.otp.send).not.toHaveBeenCalled();
  });

  it('ACC-04: locks phone, then email, then the account row (same order as sign-up), and re-reads under the lock', async () => {
    const t = setup(account());
    await t.service.update(boss, 37, { phone: '0987654321', email: 'moi@example.com' });
    expect(t.order).toEqual(['phone:0987654321', 'email:moi@example.com', 'row']);
  });

  it('ACC-04 / A-35: a guest\'s new email becomes unverified and a code is mailed to it, in the guest\'s language', async () => {
    const t = setup(account({ locale: 'en' }));
    const view = await t.service.update(boss, 37, { email: ' Moi@Example.com ' });
    await settle();
    expect(t.row.email).toBe('moi@example.com');
    expect(t.row.emailVerifiedAt).toBeNull();
    expect(view.emailVerified).toBe(false);
    expect(t.otp.send).toHaveBeenCalledWith('moi@example.com', undefined, 'en');
  });

  it('ACC-04 / A-35: a tenant\'s new email becomes unverified, with no code (no page to enter it)', async () => {
    const t = setup(account({ role: 'TENANT' }));
    await t.service.update(boss, 37, { email: 'moi@example.com' });
    await settle();
    expect(t.row.emailVerifiedAt).toBeNull();
    expect(t.otp.send).not.toHaveBeenCalled();
  });

  it('ACC-04: a mail failure after the edit is only logged; the edit stands', async () => {
    const t = setup(account());
    t.otp.send.mockRejectedValue(new Error('provider down'));
    await expect(t.service.update(boss, 37, { email: 'moi@example.com' })).resolves.toMatchObject({ email: 'moi@example.com' });
    await settle();
  });

  it('ACC-04 / AUTH-11: a guest cannot lose its email; a manager can', async () => {
    const guest = setup(account());
    await expect(guest.service.update(boss, 37, { email: null })).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED', fields: { email: expect.any(String) } },
    });
    expect(guest.tx.user.update).not.toHaveBeenCalled();
    const manager = setup(account({ role: 'MANAGER' }));
    await manager.service.update(boss, 37, { email: null });
    expect(manager.row).toMatchObject({ email: null, emailVerifiedAt: null });
  });

  it('ACC-04: a phone or email of another account -> PHONE_TAKEN / EMAIL_TAKEN on the field', async () => {
    const phone = setup(account(), { uniqueOn: 'phone' });
    await expect(phone.service.update(boss, 37, { phone: '0987654321' })).rejects.toMatchObject({ response: { code: 'PHONE_TAKEN', fields: { phone: expect.any(String) } } });
    const email = setup(account(), { uniqueOn: 'email' });
    await expect(email.service.update(boss, 37, { email: 'other@example.com' })).rejects.toMatchObject({ response: { code: 'EMAIL_TAKEN', fields: { email: expect.any(String) } } });
    expect(email.otp.send).not.toHaveBeenCalled();
  });

  it('ACC-04: nothing that differs -> no write, no audit', async () => {
    const t = setup(account());
    await t.service.update(boss, 37, { fullName: 'Khách Một', phone: '0912345678', isActive: true });
    expect(t.tx.user.update).not.toHaveBeenCalled();
    expect(t.audit.log).not.toHaveBeenCalled();
  });
});

describe('ACC-05: lock and unlock', () => {
  it('ACC-05 / AUTH-T3: locking keeps the data, ends its sessions and unused reset links only, and writes user.lock', async () => {
    const t = setup(account());
    const view = await t.service.update(boss, 37, { isActive: false }, '10.0.0.1');
    expect(view.isActive).toBe(false);
    expect(t.row).toMatchObject({ phone: '0912345678', email: 'khach@example.com', fullName: 'Khách Một' });
    expect(t.sessions.find(s => s.userId === 37)!.revokedAt).toBeInstanceOf(Date);
    expect(t.sessions.find(s => s.userId === 99)!.revokedAt).toBeNull();
    expect(t.links[0].usedAt).toBeInstanceOf(Date);
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.lock', 'user', 37, { isActive: true }, { isActive: false }, '10.0.0.1', t.tx);
    expect(t.order).toEqual(['viewing-map', 'row']); // AUTH-08 order: viewing mapping before the row
  });

  it('ACC-05: unlocking gives it back and writes user.unlock; sessions are not touched', async () => {
    const t = setup(account({ isActive: false }));
    await t.service.update(boss, 37, { isActive: true });
    expect(t.row.isActive).toBe(true);
    expect(t.tx.session.updateMany).not.toHaveBeenCalled();
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.unlock', 'user', 37, { isActive: false }, { isActive: true }, undefined, t.tx);
  });

  it('ACC-05 / AUTH-08: a manager keeps its buildings when locked (only is_active changes)', async () => {
    const t = setup(account({ role: 'MANAGER' }));
    await t.service.update(boss, 37, { isActive: false });
    expect(t.tx.user.update).toHaveBeenCalledWith({ where: { id: 37 }, data: { isActive: false } });
  });
});

describe('ACC-04 / ACC-05: who cannot be changed', () => {
  it('ACC-01: a manager calling it gets FORBIDDEN before anything is read', async () => {
    const t = setup(account());
    await expect(t.service.update({ ...boss, id: 2, role: 'MANAGER' }, 37, { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ACC-04/05: the Boss account is view only (FORBIDDEN); a deleted account is CONFLICT_STATE; unknown is NOT_FOUND', async () => {
    await expect(setup(account({ role: 'BOSS' })).service.update(boss, 37, { fullName: 'X' })).rejects.toBeInstanceOf(ForbiddenException);
    const deleted = setup(account({ passwordHash: '!deleted-account', isActive: false }));
    await expect(deleted.service.update(boss, 37, { isActive: true })).rejects.toBeInstanceOf(ConflictException);
    expect(deleted.tx.user.update).not.toHaveBeenCalled();
    await expect(setup(null).service.update(boss, 37, { fullName: 'X' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ACC-09: a guest that became a tenant meanwhile is read again under the lock and edited as a tenant', async () => {
    const t = setup(account({ role: 'TENANT' })); // the row read under the lock is the fresh one
    await t.service.update(boss, 37, { email: 'moi@example.com' });
    await settle();
    expect(t.otp.send).not.toHaveBeenCalled(); // the tenant rule applies, not the guest one
  });
});

// ACC-15 (D-54, owner 03/12/2026): expected values from docs/spec/10-auth.md ACC-14/ACC-15 and AUD-01 (user.update old → new).
describe('ACC-15: the Boss edits gender and date of birth', () => {
  it('ACC-15 / ACC-09: both are saved; one user.update keeps old → new, the date as YYYY-MM-DD; the detail shows them', async () => {
    const t = setup(account());
    const view = await t.service.update(boss, 37, { gender: 'FEMALE', dateOfBirth: '1990-05-20' }, '10.0.0.1');
    expect(t.row.gender).toBe('FEMALE');
    expect(t.row.dateOfBirth).toEqual(new Date('1990-05-20T00:00:00Z'));
    expect(t.audit.log).toHaveBeenCalledTimes(1);
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.update', 'user', 37,
      { gender: null, dateOfBirth: null }, { gender: 'FEMALE', dateOfBirth: '1990-05-20' }, '10.0.0.1', t.tx);
    expect(view).toMatchObject({ gender: 'FEMALE', dateOfBirth: '1990-05-20' });
  });

  it('ACC-14 / ACC-15: null clears both, and the history records the old values', async () => {
    const t = setup(account({ gender: 'MALE', dateOfBirth: new Date('1985-01-02T00:00:00Z') }));
    await t.service.update(boss, 37, { gender: null, dateOfBirth: null });
    expect(t.row).toMatchObject({ gender: null, dateOfBirth: null });
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.update', 'user', 37,
      { gender: 'MALE', dateOfBirth: '1985-01-02' }, { gender: null, dateOfBirth: null }, undefined, t.tx);
  });

  it('ACC-15: the same values again -> no write, no audit', async () => {
    const t = setup(account({ gender: 'OTHER', dateOfBirth: new Date('1985-01-02T00:00:00Z') }));
    await t.service.update(boss, 37, { gender: 'OTHER', dateOfBirth: '1985-01-02' });
    expect(t.tx.user.update).not.toHaveBeenCalled();
    expect(t.audit.log).not.toHaveBeenCalled();
  });
});

describe('ACC-04 / BLD-04 manager public contact', () => {
  it('changes and clears only the public phone and audits actual changes', async () => {
    const t = setup(account({ role: 'MANAGER', contactPhone: '0900000002' }));
    const view = await t.service.update(boss, 37, { contactPhone: '0987654321' });
    expect(view).toMatchObject({ phone: '0912345678', contactPhone: '0987654321' });
    expect(t.audit.log).toHaveBeenCalledWith(1, 'user.update', 'user', 37, { contactPhone: '0900000002' }, { contactPhone: '0987654321' }, undefined, t.tx);
    await t.service.update(boss, 37, { contactPhone: '0987654321' });
    expect(t.audit.log).toHaveBeenCalledTimes(1);
    expect(await t.service.update(boss, 37, { contactPhone: null })).toMatchObject({ phone: '0912345678', contactPhone: null });
  });

  it.each(['TENANT', 'GUEST'])('rejects public phone changes on a %s account', async role => {
    const t = setup(account({ role }));
    await expect(t.service.update(boss, 37, { contactPhone: null })).rejects.toMatchObject({
      response: { fields: { contactPhone: expect.any(String) } },
    });
    expect(t.tx.user.update).not.toHaveBeenCalled();
  });
});
