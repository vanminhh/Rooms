import { describe, expect, it } from 'vitest';
import { currentChatBuilding, type ChatContract } from './manager-chat-building.js';

const A = 1;
const B = 2;
const lease = (id: number, buildingId: number, movedInAt: string, endedAt: string | null = null): ChatContract => ({
  id, buildingId, status: endedAt ? 'ENDED' : 'ACTIVE', startDate: new Date(movedInAt.slice(0, 10)),
  movedInAt: new Date(movedInAt), endedAt: endedAt ? new Date(endedAt) : null, room: { code: '101' },
});

describe('CHAT-50: current building while renting in two buildings', () => {
  // BIL-06: the switch stores moved_in_at = start_date (a plain date) and ended_at = the time of the run.
  it.each([
    ['00:05 on the start date', '2026-06-01T00:05:00+07:00'],
    ['a later catch-up run', '2026-06-03T09:00:00+07:00'],
  ])('CHAT-50/BIL-06: a renewal switched at %s keeps the chat at its building', (_name, switchedAt) => {
    const result = currentChatBuilding([
      lease(1, A, '2026-01-01T09:00:00+07:00', switchedAt),
      lease(2, B, '2026-03-01T09:00:00+07:00'),
      lease(3, A, '2026-06-01'),
    ], undefined);
    expect(result).toMatchObject({ buildingId: A, transferredAt: undefined, contract: { id: 3 } });
  });

  it('CHAT-50: the chat transfers when the old tenancy ends without a renewal', () => {
    const endedAt = '2026-06-01T00:05:00+07:00';
    const result = currentChatBuilding([
      lease(1, A, '2026-01-01T09:00:00+07:00', endedAt),
      lease(2, B, '2026-03-01T09:00:00+07:00'),
    ], undefined);
    expect(result).toMatchObject({ buildingId: B, transferredAt: Date.parse(endedAt), contract: { id: 2 } });
  });
});
