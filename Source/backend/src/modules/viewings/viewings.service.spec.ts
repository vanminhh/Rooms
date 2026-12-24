import { Logger } from '@nestjs/common';
import { ViewingsService } from './viewings.service.js';
import { BuildingContactService } from '../buildings/building-contact.service.js';
import type { Mail } from '../mailer/mailer.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { TeamBotService } from '../team-chat/team-bot.service.js';
import { viewingPrisma, BOSS, MANAGER, GUEST, HOUR, NOW } from '../../../test/fixtures/viewing-prisma.js';
import { deletedViewingQuotaKey } from '../../common/building-deletion/markers.js';
import { todayHanoi } from '../../common/date/today.js';

export function setup() {
  const db = viewingPrisma();
  const settings = new SettingsService(db.prisma);
  const send = vi.fn(async (_mail: Mail) => { expect(db.inTransaction).toBe(false); });
  const postStates: Array<{ inTransaction: boolean; lastCall: string | undefined }> = [];
  const postToGroup = vi.fn(async (_body: string) => {
    postStates.push({ inTransaction: db.inTransaction, lastCall: db.calls.at(-1) });
  });
  const service = new ViewingsService(db.prisma, new BuildingContactService(settings), settings, { send }, { postToGroup } as unknown as TeamBotService);
  return { db, service, send, postToGroup, postStates };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('BE-P3-11 VIEW-06: mark deposit cancellation called', () => {
  it('SCOPE-02: a manager must have the building both at authentication and under the mapping lock', async () => {
    const { db, service } = setup();
    const row = db.add({ status: 'CANCELLED', depositCancelledByContractId: 71 });
    const denied = { status: 403, response: { message: 'OUT_OF_SCOPE' } };

    await expect(service.markCalled({ ...MANAGER, buildingIds: [] }, row.id)).rejects.toMatchObject(denied);
    db.buildings[0].managerId = 3;
    await expect(service.markCalled(MANAGER, row.id)).rejects.toMatchObject(denied);
    expect(db.prisma.viewing.updateMany).not.toHaveBeenCalled();
  });
});

describe('BE-EX-19 account bookings', () => {
  it('VIEW-01/12/14: copies account identity, saves exact hour, returns owner id and public contacts', async () => {
    const { db, service, send } = setup();
    const result = await service.book(GUEST, { roomId: 101, visitAt: HOUR, note: 'Giữ nguyên nội dung' });
    expect(result).toMatchObject({ id: 1, roomId: 101, visitAt: HOUR, status: 'NEW', note: 'Giữ nguyên nội dung', contact: { phone: '0981111111' }, bossContact: { phone: '0982222222' } });
    expect(db.rows[0]).toMatchObject({ userId: 4, guestName: 'Nguyễn Văn A', guestPhone: '0900000004', visitDate: null, timeSlot: null, source: 'WEB' });
    for (const key of ['userId', 'handledById', 'guestEmail', 'confirmedAt', 'confirmedVia', 'cancelledBy']) expect(result).not.toHaveProperty(key);
    expect(send).toHaveBeenCalledOnce();
    expect(db.calls.indexOf('commit')).toBeGreaterThan(db.calls.indexOf('insert'));
  });
  it.each(['email', 'emailVerifiedAt'])('VIEW-01: missing %s forbids booking', async field => {
    const { db, service } = setup(); db.users[3][field] = null;
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ status: 403 });
    expect(db.prisma.viewing.create).not.toHaveBeenCalled();
  });
  it('VIEW-01/AUTH-12: TENANT with email may book without email verification (owner option B)', async () => {
    const { db, service } = setup(); db.users[4].emailVerifiedAt = null;
    expect((await service.book({ ...GUEST, id: 5, role: 'TENANT' }, { roomId: 101, visitAt: HOUR })).status).toBe('NEW');
    expect(db.rows[0].userId).toBe(5);
  });
  it('VIEW-01: TENANT without email must add one to their account before booking', async () => {
    const { db, service } = setup(); db.users[4].email = null;
    await expect(service.book({ ...GUEST, id: 5, role: 'TENANT' }, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({
      status: 400, response: { code: 'VALIDATION_FAILED', fields: { email: 'Vui lòng thêm email trong tài khoản trước khi đặt lịch' } },
    });
    expect(db.prisma.viewing.create).not.toHaveBeenCalled();
  });
  it.each(['BOSS', 'MANAGER'])('VIEW-01: %s cannot use guest booking', async role => {
    const { service } = setup();
    await expect(service.book({ ...BOSS, role: role as any }, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ status: 403 });
  });
  it.each(['locked', 'maintenance', 'unpriced', 'rented', 'reserved', 'building locked'])('VIEW-01/ROOM-05: %s room is unavailable', async kind => {
    const { db, service } = setup();
    if (kind === 'locked') db.rooms[0].isActive = false;
    if (kind === 'maintenance') db.rooms[0].underMaintenance = true;
    if (kind === 'unpriced') db.rooms[0].price = null;
    if (kind === 'rented') db.rooms[0].contracts = [{ status: 'ACTIVE' }];
    if (kind === 'reserved') db.rooms[0].contracts = [{ status: 'HOLD' }];
    if (kind === 'building locked') db.buildings[0].isActive = false;
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ response: expect.objectContaining({ message: 'ROOM_NOT_AVAILABLE' }) });
    expect(db.prisma.viewing.create).not.toHaveBeenCalled();
  });
  it('VIEW-02: three WEB creations today count even when cancelled; MANUAL, another user and yesterday do not', async () => {
    const { db, service } = setup();
    db.add({ userId: 4, source: 'WEB', status: 'CANCELLED' });
    db.add({ userId: 4, source: 'WEB', status: 'CANCELLED' });
    db.add({ userId: 4, source: 'WEB', status: 'CANCELLED', createdAt: new Date('2026-11-14T16:59:59Z') });
    db.add({ userId: 4, source: 'MANUAL', status: 'CANCELLED' });
    db.add({ userId: 5, source: 'WEB', status: 'CANCELLED' });
    await service.book(GUEST, { roomId: 101, visitAt: HOUR });
    await expect(service.book(GUEST, { roomId: 102, visitAt: HOUR })).rejects.toMatchObject({ status: 429 });
    expect(db.prisma.viewing.count.mock.calls[0][0].where.createdAt).toEqual({ gte: new Date('2026-11-14T17:00:00Z'), lt: new Date('2026-11-15T17:00:00Z') });
  });
  it('VIEW-02/D-71: WEB bookings removed with a building still count against the daily limit', async () => {
    const { db, service } = setup();
    db.add({ userId: 4, source: 'WEB', status: 'CANCELLED' });
    const key = deletedViewingQuotaKey(GUEST.id, todayHanoi(NOW));
    db.prisma.setting.findUnique.mockImplementation(async ({ where }: any) =>
      where.key === key ? { value: 2 } : null);
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ status: 429 });
    expect(db.prisma.viewing.create).not.toHaveBeenCalled();
  });
  it('VIEW-02/D-71: booking remains allowed while live and deleted WEB bookings total less than three', async () => {
    const { db, service } = setup();
    db.add({ userId: 4, source: 'WEB', status: 'CANCELLED' });
    const key = deletedViewingQuotaKey(GUEST.id, todayHanoi(NOW));
    const original = db.prisma.setting.findUnique.getMockImplementation();
    db.prisma.setting.findUnique.mockImplementation(async (args: any) =>
      args.where.key === key ? { value: 1 } : original(args));
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).resolves.toBeDefined();
    expect(db.prisma.viewing.create).toHaveBeenCalledOnce();
  });
  it('VIEW-02a: duplicate open account/room refused; another room at same hour allowed', async () => {
    const { db, service } = setup();
    await service.book(GUEST, { roomId: 101, visitAt: HOUR });
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ status: 409, response: {
      code: 'CONFLICT_STATE', fields: { roomId: 'Bạn đã có lịch xem phòng này. Vui lòng xem hoặc hủy lịch cũ trong Lịch hẹn của tôi trước khi đặt lại.' },
    } });
    await expect(service.book(GUEST, { roomId: 102, visitAt: HOUR })).resolves.toMatchObject({ roomId: 102, buildingId: 10, buildingWard: 'Dịch Vọng', buildingDistrict: 'Cầu Giấy' });
    expect(db.rows).toHaveLength(2);
  });
  it('VIEW-16: WEB and MANUAL same phone share one place; fourth distinct phone refused', async () => {
    const { db, service } = setup();
    for (const phone of ['0900000004', '0911111111', '0922222222']) db.add({ guestPhone: phone });
    await service.book(GUEST, { roomId: 102, visitAt: HOUR });
    await expect(service.book({ ...GUEST, id: 5, role: 'TENANT' }, { roomId: 103, visitAt: HOUR })).rejects.toMatchObject({ response: expect.objectContaining({ message: 'VIEWING_TIME_TAKEN' }) });
  });
  it.each([201, 301])('VIEW-16/16a: room %s refuses responsible overlap or requests guest acknowledgement', async roomId => {
    const { service } = setup();
    await service.book(GUEST, { roomId: 101, visitAt: HOUR });
    await expect(service.book(GUEST, { roomId, visitAt: HOUR })).rejects.toMatchObject({ status: 409, response: roomId === 201
      ? { message: 'VIEWING_TIME_TAKEN' } : { code: 'VIEWING_OVERLAP_WARNING' } });
  });
  it('VIEW-16: responsible person cannot be at two buildings; independent manager is available', async () => {
    const { db, service } = setup(); db.add({ roomId: 201 });
    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toMatchObject({ status: 409 });
    await service.book(GUEST, { roomId: 301, visitAt: HOUR });
  });
  it('VIEW-02/16: mapping, account, phone, responsible and building locks precede the insert in one transaction', async () => {
    const { db, service } = setup(); await service.book(GUEST, { roomId: 101, visitAt: HOUR });
    const beforeInsert = db.calls.slice(0, db.calls.indexOf('insert')).join('\n');
    for (const key of ['pg_advisory_xact_lock_shared', 'viewing:account:4', 'viewing:phone:0900000004', 'viewing:responsible:2', 'viewing:building:10']) expect(beforeInsert).toContain(key);
  });
  it('VIEW-02/G-02: a lock wait across Hanoi midnight uses one new-day quota window and creation time', async () => {
    const { db, service } = setup();
    vi.setSystemTime(new Date('2026-11-14T16:59:59Z'));
    for (let i = 0; i < 3; i++) db.add({ userId: 4, source: 'WEB', status: 'CANCELLED' });
    db.prisma.$queryRaw.mockImplementation(async (_strings: TemplateStringsArray, ...values: any[]) => {
      if (values.includes('viewing:building:10')) vi.setSystemTime(new Date('2026-11-14T17:00:01Z'));
      return [];
    });
    const result = await service.book(GUEST, { roomId: 101, visitAt: HOUR });
    expect(result.createdAt).toBe('2026-11-14T17:00:01.000Z');
    expect(db.prisma.viewing.count.mock.calls[0][0].where.createdAt.gte).toEqual(new Date('2026-11-14T17:00:00Z'));
  });
});

describe('BE-EX-20 manual creation', () => {
  const dto = { roomId: 101, guestName: 'Khách nhập tay', guestPhone: '0911111111', visitAt: HOUR };
  it('VIEW-03: accepts active non-public room without owner or email', async () => {
    const { db, service, send } = setup(); db.rooms[0].price = null;
    const result = await service.create(MANAGER, dto);
    expect(result).toMatchObject({ source: 'MANUAL', status: 'NEW', handledById: 2, visitAt: HOUR });
    expect(db.rows[0].userId).toBeNull(); expect(send).not.toHaveBeenCalled();
  });
  it('VIEW-03/SCOPE-02: rechecks current manager instead of trusting stale buildingIds', async () => {
    const { db, service } = setup(); db.buildings[0].managerId = 3;
    await expect(service.create(MANAGER, dto)).rejects.toMatchObject({ status: 403 });
  });
  it('VIEW-03: locked room refuses manual creation', async () => {
    const { db, service } = setup(); db.rooms[0].isActive = false;
    await expect(service.create(BOSS, dto)).rejects.toMatchObject({ status: 409 });
  });
  it('VIEW-03/SCOPE-04: Boss may manually book an active room in a locked building; former manager cannot', async () => {
    const { db, service } = setup(); db.buildings[0].isActive = false; db.buildings[0].managerId = null as any;
    await expect(service.create(MANAGER, dto)).rejects.toMatchObject({ status: 403 });
    expect((await service.create(BOSS, dto)).status).toBe('NEW');
  });
  it('VIEW-16: manual fourth guest fails; same phone another room passes', async () => {
    const { db, service } = setup();
    for (const phone of ['0911111111', '0922222222', '0933333333']) db.add({ guestPhone: phone });
    await service.create(BOSS, { ...dto, roomId: 102 });
    await expect(service.create(BOSS, { ...dto, guestPhone: '0944444444' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('BE-TEAM-05 viewing posts', () => {
  it('TEAM-07/VIEW-19: book posts one complete Vietnamese message after commit and the unchanged email', async () => {
    const { db, service, send, postToGroup, postStates } = setup();
    const result = await service.book(GUEST, { roomId: 101, visitAt: HOUR, note: 'Gọi trước khi tới' });

    expect(postToGroup).toHaveBeenCalledExactlyOnceWith([
      'Lịch hẹn mới',
      'Khách: Nguyễn Văn A · 0900000004',
      'Phòng P101 · Tòa A',
      'Giờ hẹn: 16/11/2026, 10:00 (Asia/Ho_Chi_Minh)',
      'Ghi chú: Gọi trước khi tới',
      'Phụ trách: @Manager A',
      `Xem: /ql/lich-hen?id=${result.id}`,
    ].join('\n'), { type: 'viewing_notice', viewingId: result.id });
    expect(db.prisma.viewing.create.mock.calls[0][0].include.room.select.building.select.manager.select.fullName).toBe(true);
    expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0].to).toBe('manager@example.test');
  });

  it('TEAM-07: a slow VIEW-19 mail does not hold back the group post', async () => {
    const { service, send, postToGroup } = setup();
    let releaseMail: (() => void) | undefined;
    send.mockImplementationOnce(() => new Promise<void>(resolve => { releaseMail = resolve; }));
    const booking = service.book(GUEST, { roomId: 101, visitAt: HOUR });

    try {
      await vi.waitFor(() => {
        expect(send).toHaveBeenCalledOnce();
        expect(postToGroup).toHaveBeenCalledOnce();
      });
    } finally {
      releaseMail?.();
      await booking;
    }
    expect(send).toHaveBeenCalledOnce();
  });

  it('TEAM-07/VIEW-03: create posts one manual viewing after commit and omits an absent note', async () => {
    const { db, service, send, postToGroup, postStates } = setup();
    const result = await service.create(MANAGER, { roomId: 101, guestName: 'Trần Văn B', guestPhone: '0911111111', visitAt: HOUR });

    expect(postToGroup).toHaveBeenCalledExactlyOnceWith([
      'Lịch hẹn mới',
      'Khách: Trần Văn B · 0911111111',
      'Phòng P101 · Tòa A',
      'Giờ hẹn: 16/11/2026, 10:00 (Asia/Ho_Chi_Minh)',
      'Phụ trách: @Manager A',
      `Xem: /ql/lich-hen?id=${result.id}`,
    ].join('\n'), { type: 'viewing_notice', viewingId: result.id });
    expect(db.rows).toHaveLength(1);
    expect(postStates).toEqual([{ inTransaction: false, lastCall: 'commit' }]);
    expect(send).not.toHaveBeenCalled();
  });

  it('TEAM-07/SCOPE-04/VIEW-19: an active manager without email is mentioned while email falls back to Boss', async () => {
    const { db, service, send, postToGroup } = setup();
    db.users[1].email = null;
    await service.book(GUEST, { roomId: 101, visitAt: HOUR });

    expect(postToGroup).toHaveBeenCalledOnce();
    expect(postToGroup.mock.calls[0][0]).toContain('Phụ trách: @Manager A');
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0].to).toBe('boss@example.test');
  });

  it.each(['missing', 'inactive'])('TEAM-07/SCOPE-04: mentions the active Boss when the manager is %s', async state => {
    const { db, service, postToGroup } = setup();
    if (state === 'missing') db.buildings[0].managerId = null as any;
    else db.users[1].isActive = false;
    await service.book(GUEST, { roomId: 101, visitAt: HOUR });

    expect(postToGroup).toHaveBeenCalledOnce();
    expect(postToGroup.mock.calls[0][0]).toContain('Phụ trách: @Boss');
    expect(postToGroup.mock.calls[0][0]).not.toContain('@Manager A');
    expect(db.prisma.user.findFirst).toHaveBeenCalledWith({ where: { role: 'BOSS', isActive: true }, select: { fullName: true } });
  });

  it.each(['book', 'create'] as const)('TEAM-07/TEAM-17/VIEW-19: a failing post retains %s and logs no personal content', async action => {
    const { db, service, send, postToGroup } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    postToGroup.mockRejectedValueOnce(new Error('Nguyễn Văn A 0900000004 Gọi trước khi tới'));

    const result = action === 'book'
      ? await service.book(GUEST, { roomId: 101, visitAt: HOUR, note: 'Gọi trước khi tới' })
      : await service.create(MANAGER, { roomId: 101, guestName: 'Nguyễn Văn A', guestPhone: '0900000004', visitAt: HOUR, note: 'Gọi trước khi tới' });

    expect(result).toMatchObject({ id: 1, status: 'NEW', roomId: 101 });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ id: result.id, guestPhone: '0900000004', note: 'Gọi trước khi tới' });
    expect(postToGroup).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledExactlyOnceWith(`TEAM-07: team post failed for viewing ${result.id}; booking retained`);
    const logs = JSON.stringify(warn.mock.calls);
    for (const value of ['Nguyễn Văn A', '0900000004', 'Gọi trước khi tới']) expect(logs).not.toContain(value);
    expect(send).toHaveBeenCalledTimes(action === 'book' ? 1 : 0);
    if (action === 'book') {
      const mail = send.mock.calls[0][0];
      expect(mail.to).toBe('manager@example.test');
      for (const value of ['Nguyễn Văn A', '0900000004', 'guest@example.test', 'P101', 'Tòa A', 'Gọi trước khi tới']) expect(mail.text).toContain(value);
    }
  });

  it('TEAM-07: a failed booking write emits neither a group post nor a VIEW-19 email', async () => {
    const { db, service, send, postToGroup } = setup();
    db.prisma.viewing.create.mockRejectedValueOnce(new Error('write failed'));

    await expect(service.book(GUEST, { roomId: 101, visitAt: HOUR })).rejects.toThrow('write failed');
    expect(db.rows).toHaveLength(0);
    expect(postToGroup).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
