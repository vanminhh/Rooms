import type { Lang } from '../i18n/locale.js';
import type { Prisma, PrismaClient, ServiceUnit } from '@prisma/client';
import type { PublicContact } from '../../modules/settings/settings.service.js';
import type {
  PublicBuildingDetail, PublicBuildingSummary, PublicRateView, PublicRates, PublicRoomDetail,
  PublicRoomListItem,
} from '../../modules/rooms/public.types.js';
import { splitAmenities } from '../catalog/catalog.js';
import { formatDateOnly } from '../date/today.js';
import { ratesAfter, ratesAt, type RateView } from '../rates/rates-at.js';
import { buildEstimate, type EstimateService } from './monthly-estimate.js';
import { LEGACY_ORIGIN_KEY, legacyOrigin } from '../building-deletion/legacy-layout.js';

// Explicit field lists keep user ids, review notes and proposal data out of public bodies (PUB-04).
export const PUBLIC_ROOM_LIST_INCLUDE = {
  building: { select: { code: true, name: true, district: true, ward: true, amenities: true,
    settings: { where: { key: LEGACY_ORIGIN_KEY }, select: { value: true } } } },
  images: { select: { url: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1 },
} satisfies Prisma.RoomInclude;

export const PUBLIC_ROOM_CARD_SELECT = {
  id: true, code: true, floor: true, areaM2: true, price: true, maxOccupants: true, buildingId: true,
  roomTypes: true, roomType: true, hasBalcony: true, hasWindow: true, petsAllowed: true, ...PUBLIC_ROOM_LIST_INCLUDE,
} satisfies Prisma.RoomSelect;

type PublicRoomListRecord = Prisma.RoomGetPayload<{ select: typeof PUBLIC_ROOM_CARD_SELECT }>;

// BLD-04: the contact is computed by BuildingContactService from the manager's public fields only.
export const PUBLIC_BUILDING_INCLUDE = {
  manager: { select: { isActive: true, contactPhone: true, zaloUrl: true, facebookUrl: true } },
  settings: { where: { key: LEGACY_ORIGIN_KEY }, select: { value: true } },
} satisfies Prisma.BuildingInclude;

type PublicBuildingRecord = Prisma.BuildingGetPayload<{ include: typeof PUBLIC_BUILDING_INCLUDE }>;

export const PUBLIC_ROOM_DETAIL_INCLUDE = {
  building: { include: PUBLIC_BUILDING_INCLUDE },
  images: { select: { id: true, url: true, sortOrder: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.RoomInclude;

type PublicRoomDetailRecord = Prisma.RoomGetPayload<{ include: typeof PUBLIC_ROOM_DETAIL_INCLUDE }>;

export function toPublicRoomCard(room: PublicRoomListRecord) {
  return {
    id: room.id,
    code: room.code,
    floor: room.floor,
    areaM2: Number(room.areaM2),
    price: room.price,
    maxOccupants: room.maxOccupants,
    buildingId: room.buildingId,
    buildingCode: room.building.code,
    legacyOriginCode: legacyOrigin(room.building.code, room.building.settings),
    buildingName: room.building.name,
    district: room.building.district,
    ward: room.building.ward,
    imageUrl: room.images.at(0)?.url ?? null,
    roomTypes: room.roomTypes,
    roomType: room.roomType,
    hasBalcony: room.hasBalcony,
    hasWindow: room.hasWindow,
    petsAllowed: room.petsAllowed,
    buildingAmenities: splitAmenities(room.building.amenities).codes,
  };
}

export function toPublicRoomListItem(room: PublicRoomListRecord): PublicRoomListItem {
  // ROOM-05 guarantees a price; null here means a public query skipped publicRoomWhere.
  if (room.price === null) throw new Error(`public room ${room.id} has no price`);
  return { ...toPublicRoomCard(room), price: room.price };
}

// Json columns (furniture, amenities) hold string arrays; anything else is dropped.
function jsonStrings(value: Prisma.JsonValue): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function toPublicRateView(rate: RateView, service: { name: string; unit: ServiceUnit } | null): PublicRateView {
  return {
    kind: rate.kind,
    serviceId: rate.serviceId,
    serviceName: service?.name ?? null,
    unit: service?.unit ?? null,
    effectiveFrom: formatDateOnly(rate.effectiveFrom),
    tiers: rate.tiers,
  };
}

export interface PublicRateSet {
  electric: PublicRateView | null;
  water: PublicRateView | null;
  services: EstimateService[]; // active services only (SVC-04); rate null = no rate in effect
  upcomingRates: PublicRateView[];
}

// PUB-03, ROOM-08, SVC-04: today's rates and the upcoming ones of one building.
export async function loadPublicRates(
  db: Pick<PrismaClient, 'ratePlan' | 'service'>, buildingId: number, today: Date,
): Promise<PublicRateSet> {
  const [current, upcoming, services] = await Promise.all([
    ratesAt(db, buildingId, today),
    ratesAfter(db, buildingId, today),
    db.service.findMany({
      where: { buildingId, isActive: true },
      orderBy: { id: 'asc' },
      select: { id: true, name: true, unit: true },
    }),
  ]);
  const byId = new Map(services.map((service) => [service.id, service] as const));
  const upcomingRates = upcoming.flatMap((rate) => {
    const service = rate.serviceId === null ? undefined : byId.get(rate.serviceId);
    if (rate.kind === 'SERVICE' && !service) return []; // a locked service stays hidden (SVC-04)
    return [toPublicRateView(rate, service ?? null)];
  });
  return {
    electric: current.electric ? toPublicRateView(current.electric, null) : null,
    water: current.water ? toPublicRateView(current.water, null) : null,
    services: services.map((service) => {
      const rate = current.services.get(service.id);
      return { name: service.name, unit: service.unit, rate: rate ? toPublicRateView(rate, service) : null };
    }),
    upcomingRates,
  };
}

// Only the rates in effect today; services without a rate are listed in estimate.missing instead.
export function toPublicRates(rates: PublicRateSet): PublicRates {
  return {
    electric: rates.electric,
    water: rates.water,
    services: rates.services.flatMap((service) => (service.rate ? [service.rate] : [])),
  };
}

// BLD-04: a contact without a phone number is not shown.
export function toPublicContact(contact: PublicContact | null): PublicRoomDetail['contact'] {
  return contact?.phone
    ? { phone: contact.phone, zaloUrl: contact.zaloUrl, facebookUrl: contact.facebookUrl }
    : null;
}

export function toPublicBuildingSummary(building: PublicBuildingRecord): PublicBuildingSummary {
  return {
    id: building.id,
    code: building.code,
    legacyOriginCode: legacyOrigin(building.code, building.settings),
    name: building.name,
    address: building.address,
    district: building.district,
    ward: building.ward,
    waterMode: building.waterMode,
    amenities: splitAmenities(building.amenities).codes, // codes only: old free text is for staff (BLD-08, PUB-04)
    description: building.description,
    latitude: building.latitude == null ? null : Number(building.latitude),
    longitude: building.longitude == null ? null : Number(building.longitude),
    photoUrl: building.photoUrl ?? null,
  };
}

export function toPublicRoomOverview(room: PublicRoomDetailRecord, rates: PublicRateSet, contact: PublicContact | null) {
  return {
    id: room.id,
    code: room.code,
    floor: room.floor,
    areaM2: Number(room.areaM2),
    maxOccupants: room.maxOccupants,
    furniture: jsonStrings(room.furniture),
    description: room.description,
    roomTypes: room.roomTypes,
    roomType: room.roomType,
    hasBalcony: room.hasBalcony,
    hasWindow: room.hasWindow,
    petsAllowed: room.petsAllowed,
    price: room.price,
    images: room.images.map((image) => ({ id: image.id, url: image.url, sortOrder: image.sortOrder })),
    building: toPublicBuildingSummary(room.building),
    rates: toPublicRates(rates),
    upcomingRates: rates.upcomingRates,
    contact: toPublicContact(contact),
  };
}

export function toPublicRoomDetail(
  room: PublicRoomDetailRecord, rates: PublicRateSet, contact: PublicContact | null, lang: Lang = 'vi',
): PublicRoomDetail {
  if (room.price === null) throw new Error(`public room ${room.id} has no price`);
  const estimate = buildEstimate({
    price: room.price, waterMode: room.building.waterMode, water: rates.water, services: rates.services,
  }, lang);
  return { ...toPublicRoomOverview(room, rates, contact), price: room.price, ...estimate };
}

export function toPublicBuildingDetail(
  building: PublicBuildingRecord, rates: PublicRateSet, contact: PublicContact | null,
  roomLists: Pick<PublicBuildingDetail, 'rooms' | 'unavailableRooms'>,
): PublicBuildingDetail {
  return {
    ...toPublicBuildingSummary(building),
    floorCount: building.floorCount ?? null,
    contact: toPublicContact(contact),
    rates: toPublicRates(rates),
    upcomingRates: rates.upcomingRates,
    ...roomLists,
  };
}
