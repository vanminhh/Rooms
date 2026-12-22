import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { Logger, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AMENITIES, AMENITY_CODES, type CatalogItem, ROOM_TYPE_CODES, ROOM_TYPES } from '../../common/catalog/catalog.js';
import type { Lang } from '../../common/i18n/locale.js';
import type { PublicBuildingsService } from '../buildings/public-buildings.service.js';
import { PublicIdParamsDto, PublicRoomsQueryDto } from '../rooms/dto/public-rooms.dto.js';
import type { PublicRoomsService } from '../rooms/public-rooms.service.js';
import type { PublicRoomListItem } from '../rooms/public.types.js';
import { NEARBY_LANDMARKS } from './nearby-landmarks.js';

export const CHAT_TOOL_NAMES = ['search_rooms', 'rooms_near_landmark', 'get_room', 'list_locations', 'get_building'] as const;
export const CHAT_SEARCH_MAX = 10; // keeps tool results (tokens) small; the bot lists at most 5
export const NOT_FOUND_TEXT = 'Not found, or no longer listed publicly.';
export const LOOKUP_FAILED_TEXT = 'The lookup failed. Suggest calling the building or trying again later.';

const logger = new Logger('ChatTools');

// Catalog codes become names, so the bot never shows codes such as FREE_HOURS or APARTMENT (CHAT-04).
// 1- and 2-bedroom labels match the frontend (room.type.oneBedroom / twoBedrooms).
const ROOM_TYPE_NAMES: readonly CatalogItem[] = [
  ...ROOM_TYPES, { code: 'ONE_BEDROOM', label: '1 phòng ngủ', labelEn: 'One bedroom' }, { code: 'TWO_BEDROOM', label: '2 phòng ngủ', labelEn: 'Two bedrooms' },
];
const catalogNames = (items: readonly CatalogItem[], codes: string[], lang: Lang) =>
  codes.flatMap(code => items.filter(a => a.code === code).map(a => (lang === 'en' ? a.labelEn : a.label)));

// Only the fields the bot needs, plus the page link it hands out (CHAT-05).
const listItem = (r: PublicRoomListItem, lang: Lang) => ({
  id: r.id, code: r.code, link: `/phong/${r.id}`, building: r.buildingName, buildingId: r.buildingId,
  district: r.district, ward: r.ward, floor: r.floor, areaM2: r.areaM2, price: r.price,
  maxOccupants: r.maxOccupants, roomType: catalogNames(ROOM_TYPE_NAMES, r.roomType ? [r.roomType] : [], lang)[0] ?? null,
  roomTypes: catalogNames(ROOM_TYPE_NAMES, r.roomTypes, lang), hasBalcony: r.hasBalcony, hasWindow: r.hasWindow,
  petsAllowed: r.petsAllowed, amenities: catalogNames(AMENITIES, r.buildingAmenities, lang),
});

// Room filters shared by search_rooms and rooms_near_landmark (CHAT-02, CHAT-13).
const FILTER_PROPERTIES = {
  district: { type: 'string', description: 'District name as returned by list_locations, e.g. "Cầu Giấy"' },
  ward: { type: 'string' },
  buildingId: { type: 'integer', minimum: 1 },
  minPrice: { type: 'integer', minimum: 0 },
  maxPrice: { type: 'integer', minimum: 0 },
  minArea: { type: 'number', description: 'm²' },
  maxArea: { type: 'number', description: 'm²' },
  minOccupants: { type: 'integer', minimum: 1 },
  roomType: { type: 'string', enum: [...ROOM_TYPE_CODES] },
  amenities: { type: 'array', items: { type: 'string', enum: [...AMENITY_CODES] }, description: 'Building must have all of them' },
  balcony: { type: 'boolean' },
  window: { type: 'boolean' },
  pets: { type: 'boolean' },
} as const;

// Same rules as GET /public/rooms (PUB-01).
function roomsQuery(filters: Record<string, unknown>, limit: number) {
  const { balcony, window, pets, ...rest } = filters;
  return plainToInstance(PublicRoomsQueryDto, {
    ...rest,
    ...(balcony === true ? { balcony: 'true' } : {}),
    ...(window === true ? { window: 'true' } : {}),
    ...(pets === true ? { pets: 'true' } : {}),
    page: 1,
    limit,
  });
}

async function invalidFilter(query: PublicRoomsQueryDto): Promise<string | null> {
  // A bad filter never reaches Prisma.
  const errors = await validate(query, { whitelist: true, forbidNonWhitelisted: true });
  return errors.length > 0 ? `Invalid filter: ${errors.map((e) => e.property).join(', ')}.` : null;
}

// CHAT-13: landmark names match ignoring case and Vietnamese diacritics (đ is not a decomposable accent).
const normalizeText = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const round1 = (km: number) => Math.round(km * 10) / 10;

// Straight-line (haversine) distance in km, as the frontend's nearby search computes it (UI-21).
function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Every tool reads public data only, through the public services (ROOM-05, PUB-01..04, CHAT-02).
// Errors go back to the model as text: never a 500, never a raw DB message (CHAT-06).
async function guarded(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    if (error instanceof NotFoundException) return NOT_FOUND_TEXT; // PUB-02: missing = not public
    logger.warn(`chat tool failed: ${error instanceof Error ? error.name : 'unknown'}`);
    return LOOKUP_FAILED_TEXT;
  }
}

// CHAT-15: a missing or unreadable hotline never stops the answer.
export async function chatHotline(buildings: PublicBuildingsService): Promise<string | null> {
  try {
    return (await buildings.defaultContact())?.phone ?? null;
  } catch (error) {
    logger.warn(`chat hotline failed: ${error instanceof Error ? error.name : 'unknown'}`);
    return null;
  }
}

async function validId(id: unknown): Promise<number | null> {
  const dto = plainToInstance(PublicIdParamsDto, { id });
  return (await validate(dto)).length === 0 ? dto.id : null;
}

const ID_SCHEMA = { type: 'object', properties: { id: { type: 'integer', minimum: 1 } }, required: ['id'], additionalProperties: false } as const;

export function chatTools(rooms: PublicRoomsService, buildings: PublicBuildingsService, lang: Lang) {
  return [
    betaTool({
      name: 'search_rooms',
      description: 'Search rooms that are publicly available now. All filters are optional. Prices are whole đồng per month.',
      inputSchema: {
        type: 'object',
        properties: {
          ...FILTER_PROPERTIES,
          sort: { type: 'string', enum: ['price', '-price', 'newest'] },
          limit: { type: 'integer', minimum: 1, maximum: CHAT_SEARCH_MAX },
        },
        additionalProperties: false,
      },
      run: async (input) => {
        const { limit, ...filters } = input as Record<string, unknown>;
        const query = roomsQuery(filters, typeof limit === 'number' ? Math.min(limit, CHAT_SEARCH_MAX) : 5);
        const error = await invalidFilter(query);
        if (error) return error;
        return guarded(async () => {
          const result = await rooms.list(query);
          return { total: result.meta.total, rooms: result.data.map((r) => listItem(r, lang)) };
        });
      },
    }),
    betaTool({
      name: 'rooms_near_landmark',
      description: 'Public rooms within a straight-line radius of a fixed Hà Nội landmark (e.g. "Bách khoa"), closest first, with km. If the name matches no landmark or several, it returns candidate names: ask the visitor which one.',
      inputSchema: {
        type: 'object',
        properties: {
          landmark: { type: 'string', minLength: 1 },
          radiusKm: { type: 'integer', minimum: 1, maximum: 50, description: 'default 5' },
          ...FILTER_PROPERTIES,
        },
        required: ['landmark'],
        additionalProperties: false,
      },
      run: async (input) => {
        const { landmark, radiusKm = 5, ...filters } = input as Record<string, unknown> & { landmark: string; radiusKm?: number };
        // The model's input is not trusted: the schema is only a hint (CHAT-02).
        if (typeof landmark !== 'string') return 'Invalid filter: landmark.';
        if (!Number.isInteger(radiusKm) || radiusKm < 1 || radiusKm > 50) return 'Invalid filter: radiusKm.';
        const error = await invalidFilter(roomsQuery(filters, CHAT_SEARCH_MAX));
        if (error) return error;
        const needle = normalizeText(landmark);
        const matches = NEARBY_LANDMARKS.filter((l) => normalizeText(l.name).includes(needle));
        if (matches.length !== 1) return JSON.stringify({ candidates: (matches.length ? matches : NEARBY_LANDMARKS).map((l) => l.name) });
        const [place] = matches;
        return guarded(async () => {
          const byDistance = (await buildings.directory())
            .flatMap((b) => (b.latitude == null || b.longitude == null ? [] : [{ b, km: distanceKm(place, { latitude: b.latitude, longitude: b.longitude }) }]))
            .filter((x) => filters.buildingId === undefined || x.b.id === filters.buildingId)
            .sort((x, y) => x.km - y.km);
          const inRadius = byDistance.filter((x) => x.km <= radiusKm);
          if (inRadius.length === 0) {
            const nearest = byDistance[0];
            return { landmark: place.name, radiusKm, total: 0, rooms: [], nearestBuilding: nearest ? { building: nearest.b.name, km: round1(nearest.km) } : null };
          }
          const lists = await Promise.all(inRadius.map(async ({ b, km }) => {
            const result = await rooms.list(roomsQuery({ ...filters, buildingId: b.id }, CHAT_SEARCH_MAX));
            return { km, total: result.meta.total, rooms: result.data };
          }));
          return {
            landmark: place.name, radiusKm, total: lists.reduce((sum, l) => sum + l.total, 0),
            rooms: lists.flatMap((l) => l.rooms.map((r) => ({ ...listItem(r, lang), distanceKm: round1(l.km) }))).slice(0, CHAT_SEARCH_MAX),
          };
        });
      },
    }),
    betaTool({
      name: 'get_room',
      description: 'Details of one public room: price, deposit, monthly estimate, rates, building and contact phone.',
      inputSchema: ID_SCHEMA,
      run: async (input) => {
        const id = await validId(input.id);
        if (id === null) return NOT_FOUND_TEXT;
        return guarded(async () => {
          const { images, ...room } = await rooms.detail(id, lang);
          return {
            ...room, roomType: catalogNames(ROOM_TYPE_NAMES, room.roomType ? [room.roomType] : [], lang)[0] ?? null,
            roomTypes: catalogNames(ROOM_TYPE_NAMES, room.roomTypes, lang),
            building: { ...room.building, amenities: catalogNames(AMENITIES, room.building.amenities, lang) },
            photoCount: images.length, link: `/phong/${room.id}`,
          };
        });
      },
    }),
    betaTool({
      name: 'list_locations',
      description: 'Districts and wards that have public rooms, with room counts.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: () => guarded(() => buildings.locations()),
    }),
    betaTool({
      name: 'get_building',
      description: 'Details of one building: address, amenities, rates, contact phone and its public rooms.',
      inputSchema: ID_SCHEMA,
      run: async (input) => {
        const id = await validId(input.id);
        if (id === null) return NOT_FOUND_TEXT;
        return guarded(async () => {
          const building = await buildings.detail(id);
          return { ...building, amenities: catalogNames(AMENITIES, building.amenities, lang), rooms: building.rooms.map((r) => listItem(r, lang)) };
        });
      },
    }),
  ];
}
