import { BOSS, MANAGER, NOW, setupViewings } from '../../../test/fixtures/viewing-prisma.js';
import { assignViewing, previewViewingAssignment } from './viewing-assignment.js';

const recipient = { ...MANAGER, id: 3, buildingIds: [30] };
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe('Rio viewing assignments', () => {
  it.each([BOSS, MANAGER])('lets $role hand a single viewing to a manager from a different building', async actor => {
    const { db, service } = setupViewings();
    const viewing = db.add();
    const sibling = db.add({ roomId: 102 });
    await expect(previewViewingAssignment(db.prisma, actor, viewing.id, recipient.id)).resolves.toMatchObject({
      viewingId: viewing.id, assigneeId: recipient.id, responsibleId: MANAGER.id,
    });
    expect(db.rows[0].assigneeId).toBeNull();
    await assignViewing(db.prisma, actor, viewing.id, recipient.id, MANAGER.id);
    const visible = await service.list(recipient, { from: '2026-11-16', to: '2026-11-16' });
    expect(visible.data.map(item => item.id)).toEqual([viewing.id]);
    expect(visible.data[0]).toMatchObject({ assigneeName: 'Manager B', roomCode: 'P101', canCreateContract: false });
    expect((await service.list(recipient, { id: sibling.id })).data).toEqual([]);
    await expect(service.update(recipient, sibling.id, { note: 'test' })).rejects.toMatchObject({ status: 403 });
    await expect(service.confirm(recipient, viewing.id, { via: 'PHONE' })).resolves.toMatchObject({ status: 'CONFIRMED' });
    expect(db.buildings[0].managerId).toBe(MANAGER.id);
  });

  it('refuses an unrelated manager, a stale proposal and a disabled recipient', async () => {
    const { db } = setupViewings();
    const viewing = db.add();
    await expect(assignViewing(db.prisma, recipient, viewing.id, recipient.id, MANAGER.id)).rejects.toMatchObject({ status: 403 });
    await expect(assignViewing(db.prisma, BOSS, viewing.id, recipient.id, BOSS.id)).rejects.toMatchObject({ status: 409 });
    db.users.find(user => user.id === recipient.id).isActive = false;
    await expect(assignViewing(db.prisma, BOSS, viewing.id, recipient.id, MANAGER.id)).rejects.toMatchObject({ status: 404 });
    expect(db.rows[0].assigneeId).toBeNull();
  });

  it('refuses a closed appointment and a collision with another building at the same time', async () => {
    const { db } = setupViewings();
    const closed = db.add({ status: 'DONE' });
    const open = db.add({ status: 'CONFIRMED' });
    db.add({ roomId: 301 });
    await expect(assignViewing(db.prisma, BOSS, closed.id, recipient.id, MANAGER.id)).rejects.toMatchObject({ status: 409 });
    await expect(assignViewing(db.prisma, BOSS, open.id, recipient.id, MANAGER.id)).rejects.toMatchObject({
      status: 409, response: { message: 'VIEWING_TIME_TAKEN' },
    });
    expect(db.rows.every(viewing => viewing.assigneeId === null)).toBe(true);
  });

  it('uses the new host when checking availability for subsequent bookings', async () => {
    const { db, service } = setupViewings();
    const viewing = db.add();
    await assignViewing(db.prisma, BOSS, viewing.id, recipient.id, MANAGER.id);
    const details = { guestName: 'Visitor', guestPhone: '0901234567', visitAt: viewing.visitAt.toISOString() };
    await expect(service.create(BOSS, { ...details, roomId: 301 })).rejects.toMatchObject({
      status: 409, response: { message: 'VIEWING_TIME_TAKEN' },
    });
    await expect(service.create(BOSS, { ...details, roomId: 201 })).resolves.toMatchObject({ roomId: 201 });
  });
});
