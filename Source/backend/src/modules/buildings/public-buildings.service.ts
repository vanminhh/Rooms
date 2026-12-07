import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-code.js';
import { todayHanoi } from '../../common/date/today.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { buildingInventoryRoomWhere, publicBuildingWhere, publicRoomWhere } from '../../common/rooms/public-room.js';
import {
  loadPublicRates, PUBLIC_BUILDING_INCLUDE, PUBLIC_ROOM_CARD_SELECT, PUBLIC_ROOM_LIST_INCLUDE,
  toPublicBuildingDetail, toPublicRoomCard, toPublicRoomListItem,
} from '../../common/rooms/public-view.js';
import { BuildingContactService } from './building-contact.service.js';
import type { PublicBuildingDetail, PublicRoomListItem, PublicUnavailableRoom } from '../rooms/public.types.js';
import { deriveRoomStatus } from '../rooms/room-status.js';

export interface PublicLocation {
  district: string;
  roomCount: number;
  wards: { ward: string; roomCount: number }[];
}

const byName = (a: string, b: string): number => a.localeCompare(b, 'vi');

@Injectable()
export class PublicBuildingsService {
  constructor(private readonly prisma: PrismaService, private readonly contacts: BuildingContactService) {}

  // BLD-05: the building page remains open when its last vacancy is rented.
  async detail(reference: number | { code: string }, includeInventory = false): Promise<PublicBuildingDetail> {
    const today = todayHanoi();
    const building = await this.prisma.building.findFirst({
      where: { ...(typeof reference === 'number' ? { id: reference } : reference), ...publicBuildingWhere(today, includeInventory) },
      include: PUBLIC_BUILDING_INCLUDE,
    });
    if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
    const [rates, roomLists, contact] = await Promise.all([
      loadPublicRates(this.prisma, building.id, today),
      this.roomLists(building.id, today, includeInventory),
      this.contacts.buildingContact(building),
    ]);
    return toPublicBuildingDetail(building, rates, contact, roomLists);
  }

  private async roomLists(id: number, today: Date, includeInventory: boolean): Promise<Pick<PublicBuildingDetail, 'rooms' | 'unavailableRooms'>> {
    if (!includeInventory) {
      const rooms = await this.prisma.room.findMany({
        where: { AND: [{ buildingId: id }, publicRoomWhere(today)] },
        include: PUBLIC_ROOM_LIST_INCLUDE,
        orderBy: [{ price: 'asc' }, { id: 'asc' }],
      });
      return { rooms: rooms.map(toPublicRoomListItem) };
    }

    const inventory = await this.prisma.room.findMany({
      where: { AND: [{ buildingId: id }, buildingInventoryRoomWhere(today)] },
      select: {
        ...PUBLIC_ROOM_CARD_SELECT,
        underMaintenance: true,
        contracts: { where: { status: { in: ['ACTIVE', 'HOLD'] } }, select: { status: true } },
      },
      orderBy: [{ price: 'asc' }, { id: 'asc' }],
    });
    const rooms: PublicRoomListItem[] = [];
    const unavailableRooms: PublicUnavailableRoom[] = [];
    for (const room of inventory) {
      const status = deriveRoomStatus(room);
      if (status === 'Trống' && room.price !== null) rooms.push(toPublicRoomListItem(room));
      else unavailableRooms.push({ ...toPublicRoomCard(room), status: status === 'Trống' ? 'Chưa mở thuê' : status });
    }
    return { rooms, unavailableRooms };
  }

  // BLD-05: only districts and wards with at least one public room, counted by public rooms.
  async locations(): Promise<PublicLocation[]> {
    const today = todayHanoi();
    const buildings = await this.prisma.building.findMany({
      where: publicBuildingWhere(today),
      select: { district: true, ward: true, _count: { select: { rooms: { where: publicRoomWhere(today) } } } },
    });
    const wardCounts = new Map<string, Map<string, number>>();
    for (const building of buildings) {
      const wards = wardCounts.get(building.district) ?? new Map<string, number>();
      wards.set(building.ward, (wards.get(building.ward) ?? 0) + building._count.rooms);
      wardCounts.set(building.district, wards);
    }
    return [...wardCounts]
      .sort(([a], [b]) => byName(a, b))
      .map(([district, wards]) => ({
        district,
        roomCount: [...wards.values()].reduce((sum, count) => sum + count, 0),
        wards: [...wards]
          .sort(([a], [b]) => byName(a, b))
          .map(([ward, roomCount]) => ({ ward, roomCount })),
      }));
  }
}
