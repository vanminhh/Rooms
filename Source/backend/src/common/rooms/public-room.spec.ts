import { buildingInventoryRoomWhere, viewableRoomWhere, publicRoomWhere, publicBuildingWhere } from './public-room.js';
import { matches } from '../../../test/fixtures/public-room-where.js';

// CP-4 (BE-P2-06) · ROOM-05, R2-1, BLD-05, RATE-06.
// Tests both the exact shape of the `where` object PLAN 2.6 defines, and (because Prisma
// is not run here) a hand-written seed-shaped fixture check: a tiny generic evaluator that
// interprets the where object (equality, {not}, {in}, {lte}, relation {some}/{none}, AND)
// against plain fixtures, so we actually exercise the filtering logic and not just its shape.

const d = (s: string): Date => new Date(`${s}T00:00:00Z`);
const TODAY = d('2026-11-01');

// Seed-shaped fixtures (mirrors prisma/seed.ts: CG01 has rooms 203 (ACTIVE contract HD000001)
// and 301 (price: null); DD01 has room 101, fully qualifying). Not imported from seed.ts:
// BUILDINGS is not exported there yet (that export lands in CP-6 of this same plan), and the
// draft import rule forbids importing a main file not yet copied into the draft.
function ratePlans(effectiveFrom: Date) {
  return [
    { kind: 'ELECTRIC', status: 'APPROVED', effectiveFrom },
    { kind: 'WATER', status: 'APPROVED', effectiveFrom },
  ];
}

function makeBuilding(overrides: Partial<{ isActive: boolean; ratePlans: unknown[] }> = {}) {
  return { isActive: true, ratePlans: ratePlans(d('2026-09-01')), ...overrides };
}

function makeRoom(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    isActive: true,
    underMaintenance: false,
    price: 2_000_000,
    contracts: [] as { status: string }[],
    building: makeBuilding(),
    ...overrides,
  };
}

describe('ROOM-05 / R2-1 / BE-P2-06: publicRoomWhere shape', () => {
  it('ROOM-05 / BE-P2-06 #16: includes the owner-approved catalog exclusions and availability conditions', () => {
    expect(publicRoomWhere(TODAY)).toMatchObject({
      NOT: { code: { in: ['101', '102'] } },
      isActive: true,
      underMaintenance: false,
      price: { not: null },
      contracts: { none: { status: { in: ['HOLD', 'ACTIVE'] } } },
      building: {
        isActive: true,
        AND: [
          { ratePlans: { some: { kind: 'ELECTRIC', status: 'APPROVED', effectiveFrom: { lte: TODAY } } } },
          { ratePlans: { some: { kind: 'WATER', status: 'APPROVED', effectiveFrom: { lte: TODAY } } } },
        ],
      },
    });
  });

  it('RATE-06 / BE-P2-06 #17: the `today` argument is used as-is for both rate branches, never recomputed', () => {
    const t1 = new Date('2026-01-01T00:00:00Z');
    const t2 = new Date('2026-06-01T00:00:00Z');
    const w1 = publicRoomWhere(t1) as unknown as { building: { AND: { ratePlans: { some: { effectiveFrom: { lte: Date } } } } }[] };
    const w2 = publicRoomWhere(t2) as unknown as { building: { AND: { ratePlans: { some: { effectiveFrom: { lte: Date } } } } }[] };
    expect(w1.building.AND[0].ratePlans.some.effectiveFrom.lte).toBe(t1);
    expect(w1.building.AND[1].ratePlans.some.effectiveFrom.lte).toBe(t1);
    expect(w2.building.AND[0].ratePlans.some.effectiveFrom.lte).toBe(t2);
  });
});

describe('ROOM-05 / BE-P2-06: publicRoomWhere against seed-shaped fixtures', () => {
  it('ROOM-05 / BE-P2-06 #18: CG01/301 shape (price: null) is never public', () => {
    const room301 = makeRoom({ price: null });
    expect(matches(room301, publicRoomWhere(TODAY))).toBe(false);
  });

  it('ROOM-05 / BE-P2-06 #19: CG01/203 shape (ACTIVE contract HD000001) is never public', () => {
    const room203 = makeRoom({ contracts: [{ status: 'ACTIVE' }] });
    expect(matches(room203, publicRoomWhere(TODAY))).toBe(false);
  });

  it('ROOM-03/05 / BE-P2-06 #20: underMaintenance = true, everything else fine, is never public', () => {
    const room = makeRoom({ underMaintenance: true });
    expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
  });

  it('BLD-06 / BE-P2-06 #21: active room but building.isActive = false is never public', () => {
    const room = makeRoom({ building: makeBuilding({ isActive: false }) });
    expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
  });

  it('R2-1 / BLD-05 / BE-P2-06 #22: building missing ELECTRIC (only WATER) is never public', () => {
    const room = makeRoom({ building: makeBuilding({ ratePlans: [{ kind: 'WATER', status: 'APPROVED', effectiveFrom: d('2026-09-01') }] }) });
    expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
  });

  it('R2-1 / BLD-05 / BE-P2-06 #22b: building missing WATER (only ELECTRIC) is never public', () => {
    const room = makeRoom({ building: makeBuilding({ ratePlans: [{ kind: 'ELECTRIC', status: 'APPROVED', effectiveFrom: d('2026-09-01') }] }) });
    expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
  });

  it('RATE-06 / BE-P2-06 #23: building has both rate plans but effective tomorrow -> never public', () => {
    const tomorrow = d('2026-11-02');
    const room = makeRoom({ building: makeBuilding({ ratePlans: ratePlans(tomorrow) }) });
    expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
  });

  it('ROOM-05 / BE-P2-06 #24: a HOLD contract hides the room; CANCELLED/ENDED do not', () => {
    const roomHold = makeRoom({ contracts: [{ status: 'HOLD' }] });
    expect(matches(roomHold, publicRoomWhere(TODAY))).toBe(false);

    const roomCancelled = makeRoom({ contracts: [{ status: 'CANCELLED' }] });
    expect(matches(roomCancelled, publicRoomWhere(TODAY))).toBe(true);

    const roomEnded = makeRoom({ contracts: [{ status: 'ENDED' }] });
    expect(matches(roomEnded, publicRoomWhere(TODAY))).toBe(true);
  });

  it.each(['CG01', 'DD01', 'HM01', 'OTHER'])('ROOM-05 / PUB-01: exact room codes are excluded only in the three designated buildings (%s)', buildingCode => {
    const building = { ...makeBuilding(), code: buildingCode };
    for (const code of ['101', '102', '201', '1101']) {
      expect(matches(makeRoom({ code, building }), publicRoomWhere(TODAY))).toBe(
        buildingCode === 'OTHER' || (code !== '101' && code !== '102'),
      );
    }
  });

  it('BLD-13/D-71: a reused code does not hide new rooms, while a renamed original retains its parking exclusion', () => {
    const replacement = { ...makeBuilding(), code: 'CG01', settings: [{ key: 'legacy_model_origin', value: 'none' }] };
    const renamed = { ...makeBuilding(), code: 'NEW01', settings: [{ key: 'legacy_model_origin', value: 'CG01' }] };
    expect(matches(makeRoom({ code: '101', building: replacement }), publicRoomWhere(TODAY))).toBe(true);
    expect(matches(makeRoom({ code: '101', building: renamed }), publicRoomWhere(TODAY))).toBe(false);
  });
});

describe('BLD-05 / BE-P2-06: publicBuildingWhere', () => {
  it('UI-25 / BLD-05 / ROOM-05: renting the last apartment keeps its building and room viewable, but removes both from availability', () => {
    const rooms = [makeRoom(), makeRoom({ contracts: [{ status: 'ACTIVE' }] })];
    const building = { isActive: true, rooms };
    expect(matches(building, publicBuildingWhere(TODAY))).toBe(true);
    rooms[0].contracts.push({ status: 'ACTIVE' });
    expect(matches(building, publicBuildingWhere(TODAY, true))).toBe(true);
    expect(matches(building, publicBuildingWhere(TODAY))).toBe(false);
    for (const room of rooms) {
      expect(matches(room, viewableRoomWhere(TODAY))).toBe(true);
      expect(matches(room, publicRoomWhere(TODAY))).toBe(false);
    }
    const occupiedWithoutPrice = makeRoom({ price: null, contracts: [{ status: 'ACTIVE' }] });
    expect(matches(occupiedWithoutPrice, viewableRoomWhere(TODAY))).toBe(true);
    const held = makeRoom({ contracts: [{ status: 'HOLD' }] });
    expect(matches(held, viewableRoomWhere(TODAY))).toBe(false);
    expect(matches({ isActive: true, rooms: [held] }, publicBuildingWhere(TODAY, true))).toBe(true);
  });

  it('UI-25 / PUB-02: public inventory excludes locked or unpublished buildings, inactive rooms and parking even with an active contract', () => {
    const rented = makeRoom({ code: '201', contracts: [{ status: 'ACTIVE' }] });
    const hidden = [
      { ...rented, isActive: false },
      { ...rented, building: makeBuilding({ isActive: false }) },
      { ...rented, code: '101', building: { ...makeBuilding(), code: 'CG01' } },
      { ...rented, building: makeBuilding({ ratePlans: [] }) },
      { ...rented, building: makeBuilding({ ratePlans: ratePlans(d('2026-11-02')) }) },
      makeRoom({ price: null }), makeRoom({ underMaintenance: true }),
    ];
    for (const room of hidden) {
      expect(matches(room, viewableRoomWhere(TODAY))).toBe(false);
      expect(matches({ isActive: true, rooms: [room] }, publicBuildingWhere(TODAY, true))).toBe(false);
    }
    expect(matches({ isActive: false, rooms: [rented] }, publicBuildingWhere(TODAY, true))).toBe(false);
    expect(matches({ isActive: true, rooms: [] }, publicBuildingWhere(TODAY, true))).toBe(false);
  });

  it('UI-25/ROOM-05: inventory admits occupied rooms, but excludes locked rooms, parking and buildings without current rates', () => {
    const where = buildingInventoryRoomWhere(TODAY);
    const building = { ...makeBuilding(), code: 'CG01' };
    const occupied = makeRoom({ code: '201', building, contracts: [{ status: 'ACTIVE' }] });
    expect(matches(occupied, where)).toBe(true);
    expect(matches(occupied, publicRoomWhere(TODAY))).toBe(false);
    expect(matches({ ...occupied, isActive: false }, where)).toBe(false);
    for (const code of ['CG01', 'DD01', 'HM01']) {
      for (const roomCode of ['101', '102']) {
        expect(matches({ ...occupied, code: roomCode, building: { ...building, code } }, where)).toBe(false);
      }
    }
    expect(matches({ ...occupied, code: 'A101' }, where)).toBe(true);
    expect(matches({ ...occupied, building: { ...building, isActive: false } }, where)).toBe(false);
    expect(matches({ ...occupied, building: { ...building, ratePlans: [] } }, where)).toBe(false);
  });
  it('BLD-05 / BE-P2-06 #26a: a building with no public room at all is never public', () => {
    const building = { isActive: true, rooms: [makeRoom({ price: null }), makeRoom({ underMaintenance: true })] };
    expect(matches(building, publicBuildingWhere(TODAY))).toBe(false);
  });

  it('BLD-05 / BE-P2-06 #26b: a building with at least one public room is public', () => {
    const building = { isActive: true, rooms: [makeRoom({ price: null }), makeRoom()] };
    expect(matches(building, publicBuildingWhere(TODAY))).toBe(true);
  });
});
