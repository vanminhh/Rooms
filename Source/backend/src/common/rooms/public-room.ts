import type { Prisma } from '@prisma/client';
import { LEGACY_ORIGIN_KEY, PARKING_ORIGINS } from '../building-deletion/legacy-layout.js';

// Active inventory is visible as a building card even when it is not rentable.
export function activeBuildingInventoryRoomWhere(): Prisma.RoomWhereInput {
  return {
    NOT: { code: { in: ['101', '102'] }, building: { OR: [
      { code: { in: [...PARKING_ORIGINS] }, settings: { none: { key: LEGACY_ORIGIN_KEY } } },
      ...PARKING_ORIGINS.map(origin => ({ settings: { some: { key: LEGACY_ORIGIN_KEY, value: { equals: origin } } } })),
    ] } },
    isActive: true,
    building: { isActive: true },
  };
}

// Floors used for parking and inactive rooms are excluded from rental listings.
export function buildingInventoryRoomWhere(today: Date): Prisma.RoomWhereInput {
  return {
    ...activeBuildingInventoryRoomWhere(),
    building: {
      isActive: true,
      AND: [
        { ratePlans: { some: { kind: 'ELECTRIC', status: 'APPROVED', effectiveFrom: { lte: today } } } },
        { ratePlans: { some: { kind: 'WATER', status: 'APPROVED', effectiveFrom: { lte: today } } } },
      ],
    },
  };
}

const currentContract = { status: { in: ['HOLD', 'ACTIVE'] } } satisfies Prisma.ContractWhereInput;
const rentableRoom = {
  underMaintenance: false, price: { not: null }, contracts: { none: currentContract },
} satisfies Prisma.RoomWhereInput;

// ROOM-05: search and viewing requests require a rentable room.
export function publicRoomWhere(today: Date): Prisma.RoomWhereInput {
  return { ...buildingInventoryRoomWhere(today), ...rentableRoom };
}

// UI-25: a rented apartment can be viewed. A reservation also keeps its building page visible.
export function viewableRoomWhere(today: Date, includeReserved = false): Prisma.RoomWhereInput {
  return {
    ...buildingInventoryRoomWhere(today),
    OR: [rentableRoom, { contracts: { some: includeReserved ? currentContract : { status: 'ACTIVE' } } }],
  };
}

export function publicBuildingWhere(today: Date, includeInventory = false): Prisma.BuildingWhereInput {
  return { isActive: true, rooms: { some: includeInventory ? viewableRoomWhere(today, true) : publicRoomWhere(today) } };
}
