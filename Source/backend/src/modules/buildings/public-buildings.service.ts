import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-code.js';
import { HANOI_OFFSET_MS, todayHanoi } from '../../common/date/today.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { activeBuildingInventoryRoomWhere, publicBuildingWhere, publicRoomWhere } from '../../common/rooms/public-room.js';
import {
  loadPublicRates, PUBLIC_BUILDING_INCLUDE, PUBLIC_ROOM_CARD_SELECT, PUBLIC_ROOM_LIST_INCLUDE,
  toPublicBuildingDetail, toPublicRoomCard, toPublicRoomListItem,
} from '../../common/rooms/public-view.js';
import type { PublicRateSet } from '../../common/rooms/public-view.js';
import { BuildingContactService } from './building-contact.service.js';
import type { PublicBuildingDetail, PublicRoomListItem, PublicUnavailableRoom } from '../rooms/public.types.js';
import { deriveRoomStatus } from '../rooms/room-status.js';
import { revenueReceipts } from '../reports/revenue-receipts.js';
import { LEGACY_ORIGIN_KEY, legacyOrigin } from '../../common/building-deletion/legacy-layout.js';

export interface PublicLocation {
  district: string;
  roomCount: number;
  wards: { ward: string; roomCount: number }[];
}

const byName = (a: string, b: string): number => a.localeCompare(b, 'vi');

@Injectable()
export class PublicBuildingsService {
  constructor(private readonly prisma: PrismaService, private readonly contacts: BuildingContactService) {}

  // CHAT-15: the general contact, for a person who names no building. No manager = the default contact.
  defaultContact() {
    return this.contacts.buildingContact({ manager: null });
  }

  // PUB-08: the directory includes every active building, even before it has rooms.
  async directory() {
    const rows = await this.prisma.building.findMany({ where: { isActive: true },
      select: { id: true, code: true, name: true, address: true, ward: true, district: true,
        latitude: true, longitude: true, photoUrl: true,
        settings: { where: { key: LEGACY_ORIGIN_KEY }, select: { value: true } } }, orderBy: [{ code: 'asc' }, { id: 'asc' }] });
    return rows.map(({ settings, ...row }) => ({ ...row, legacyOriginCode: legacyOrigin(row.code, settings), latitude: row.latitude == null ? null : Number(row.latitude),
      longitude: row.longitude == null ? null : Number(row.longitude) }));
  }

  async featured() {
    const now = new Date();
    const today = todayHanoi(now);
    const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1) - HANOI_OFFSET_MS);
    const vacancy = publicRoomWhere(today);
    const buildings = await this.prisma.building.findMany({
      where: publicBuildingWhere(today, true),
      select: {
        id: true, code: true, name: true, district: true, ward: true, address: true, description: true, photoUrl: true,
        _count: { select: { rooms: { where: vacancy } } },
        rooms: { where: vacancy, orderBy: [{ price: 'asc' }, { id: 'asc' }], take: 1, select: { price: true } },
      },
    });
    if (!buildings.length) return [];
    const receipts = await revenueReceipts(this.prisma, { buildingId: { in: buildings.map(b => b.id) } }, { gte: from, lte: now });
    const totals = new Map<number, number>();
    for (const { buildingId, amount } of receipts) totals.set(buildingId, (totals.get(buildingId) ?? 0) + amount);
    return buildings.sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0) || a.id - b.id)
      .slice(0, 3).map(({ rooms, _count, ...building }) => ({
        ...building, vacancyCount: _count.rooms, lowestPrice: rooms[0]?.price ?? null,
      }));
  }

  // BLD-05: the building page remains open when its last vacancy is rented.
  async detail(reference: number | { code: string }, includeInventory = false): Promise<PublicBuildingDetail> {
    const today = todayHanoi();
    const building = await this.prisma.building.findFirst({
      where: { ...(typeof reference === 'number' ? { id: reference } : reference),
        ...(includeInventory ? { isActive: true } : publicBuildingWhere(today)) },
      include: PUBLIC_BUILDING_INCLUDE,
      // D-70: show the entered floor count publicly, while other planning fields stay omitted.
      omit: { floorCount: false },
    });
    if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
    const ratesRequest = loadPublicRates(this.prisma, building.id, today);
    const [rates, roomLists, contact] = await Promise.all([
      ratesRequest,
      this.roomLists(building.id, today, includeInventory, ratesRequest),
      this.contacts.buildingContact(building),
    ]);
    return toPublicBuildingDetail(building, rates, contact, roomLists);
  }

  private async roomLists(id: number, today: Date, includeInventory: boolean, ratesRequest: Promise<PublicRateSet>): Promise<Pick<PublicBuildingDetail, 'rooms' | 'unavailableRooms'>> {
    if (!includeInventory) {
      const rooms = await this.prisma.room.findMany({
        where: { AND: [{ buildingId: id }, publicRoomWhere(today)] },
        include: PUBLIC_ROOM_LIST_INCLUDE,
        orderBy: [{ price: 'asc' }, { id: 'asc' }],
      });
      return { rooms: rooms.map(toPublicRoomListItem) };
    }

    const [inventory, rentable, rates] = await Promise.all([this.prisma.room.findMany({
      where: { AND: [{ buildingId: id }, activeBuildingInventoryRoomWhere()] },
      select: {
        ...PUBLIC_ROOM_CARD_SELECT,
        underMaintenance: true,
        contracts: { where: { status: { in: ['ACTIVE', 'HOLD'] } }, select: { status: true } },
      },
      orderBy: [{ price: 'asc' }, { id: 'asc' }],
    }), this.prisma.room.findMany({ where: { AND: [{ buildingId: id }, publicRoomWhere(today)] }, select: { id: true } }), ratesRequest]);
    const rentableIds = new Set(rentable.map(room => room.id));
    const rooms: PublicRoomListItem[] = [];
    const unavailableRooms: PublicUnavailableRoom[] = [];
    for (const room of inventory) {
      const status = deriveRoomStatus(room);
      // D-63: without both current utility rates, occupied rooms are hidden instead of linking to a 404.
      if (status === 'Đang thuê' && (!rates.electric || !rates.water)) continue;
      if (status === 'Trống' && room.price !== null && rentableIds.has(room.id)) rooms.push(toPublicRoomListItem(room));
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
