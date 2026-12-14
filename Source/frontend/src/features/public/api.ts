import { apiRequest, apiRequestPage, listPath } from '../../shared/api'
import type { ListPage } from '../../shared/api'
import type { RoomStatus } from '../../shared/status-labels'

// Mirrors Source/backend/src/modules/rooms/public.types.ts; the BE returns no internal fields (PUB-04).
export type PublicRoomType = 'STUDIO' | 'LOFT' | 'ONE_BEDROOM' | 'TWO_BEDROOM'

// ROOM-10: null = "chưa nhập"; the page shows nothing for it.
export interface PublicRoomAttributes {
  roomTypes?: string[] // Older cached responses only carry roomType.
  roomType: PublicRoomType | null
  hasBalcony: boolean | null
  hasWindow: boolean | null
  petsAllowed: boolean | null
}

// GET /public/filters (PUB-06): the only source of labels, so the FE keeps no second list.
export interface PublicCatalogItem {
  code: string
  label: string
  labelEn: string
}

export interface PublicFiltersView {
  amenities: PublicCatalogItem[]
  roomTypes: PublicCatalogItem[]
}

export interface PublicRoomListItem extends PublicRoomAttributes {
  id: number
  code: string
  floor: number
  areaM2: number
  price: number
  maxOccupants: number
  buildingId: number
  buildingCode: string
  legacyOriginCode?: string | null
  buildingName: string
  district: string
  ward: string
  imageUrl: string | null
  buildingAmenities: string[] // catalog codes only (BLD-08)
}

export interface PublicLocation {
  district: string
  roomCount: number
  wards: { ward: string; roomCount: number }[]
}

export interface PublicRateTier {
  tierNo: number
  upTo: number | null
  unitPrice: number
}

export interface PublicRateView {
  kind: 'ELECTRIC' | 'WATER' | 'SERVICE'
  serviceId: number | null
  serviceName: string | null
  unit: 'ROOM' | 'PERSON' | 'VEHICLE' | null
  effectiveFrom: string
  tiers: PublicRateTier[]
}

export interface PublicRates {
  electric: PublicRateView | null
  water: PublicRateView | null
  services: PublicRateView[]
}

export interface PublicEstimate {
  items: { label: string; amount: number }[]
  missing: string[]
  meteredNote: string
}

export interface PublicBuildingSummary {
  id: number
  code: string
  legacyOriginCode?: string | null
  name: string
  address: string
  district: string
  ward: string
  waterMode: 'PER_M3' | 'PER_PERSON'
  amenities: string[]
  description: string | null
  latitude?: number | null
  longitude?: number | null
  photoUrl?: string | null
}

export interface PublicBuildingLocation {
  id: number; code: string; name: string; address: string; district: string; ward: string
  legacyOriginCode?: string | null
  latitude: number | null; longitude: number | null; photoUrl: string | null
}

export interface PublicRoomDetail extends PublicRoomAttributes {
  id: number
  code: string
  floor: number
  areaM2: number
  maxOccupants: number
  furniture: string[]
  description: string | null
  price: number
  deposit: number
  monthlyEstimate: number
  estimate: PublicEstimate
  images: { id: number; url: string; sortOrder: number }[]
  building: PublicBuildingSummary
  rates: PublicRates
  upcomingRates: PublicRateView[]
  contact: { phone: string; zaloUrl: string | null; facebookUrl: string | null } | null
}

export interface PublicBuildingDetail extends PublicBuildingSummary {
  floorCount?: number | null // Optional while an older API version is being deployed.
  contact: PublicRoomDetail['contact']
  rates: PublicRates
  upcomingRates: PublicRateView[]
  rooms: PublicRoomListItem[]
  unavailableRooms?: PublicUnavailableRoom[]
}

export interface PublicUnavailableRoom extends Omit<PublicRoomListItem, 'price'> {
  price: number | null
  status: Exclude<RoomStatus, 'Trống'> | 'Chưa mở thuê'
}

export interface PublicRentedRoomDetail extends Omit<PublicRoomDetail, 'price' | 'deposit' | 'monthlyEstimate' | 'estimate'> {
  price: number | null
  status: 'Đang thuê'
}

export type PublicRoomSort = 'price' | '-price' | 'area' | '-area' | 'newest'

export interface PublicRoomsQuery {
  q?: string
  district?: string
  ward?: string
  buildingId?: number
  minPrice?: number
  maxPrice?: number
  minArea?: number
  maxArea?: number
  minOccupants?: number
  floor?: number
  amenities?: string // 'ELEVATOR,PARKING'
  balcony?: true
  window?: true
  pets?: true
  roomType?: string
  sort?: PublicRoomSort
  page?: number
  limit?: number
}

export const publicQueryKeys = {
  studentPromo: ['public', 'student-promo'] as const,
  locations: ['public', 'locations'] as const,
  filters: ['public', 'filters'] as const,
  featured: ['public', 'featured'] as const,
  rooms: (query: PublicRoomsQuery) => ['public', 'rooms', query] as const,
  room: (id: number) => ['public', 'room', id] as const,
  roomInventory: (id: number, lang: string) => ['public', 'room', id, 'inventory', lang] as const,
  building: (id: number) => ['public', 'building', id] as const,
  buildings: ['public', 'buildings'] as const,
}

export const studentPromoQuery = {
  queryKey: publicQueryKeys.studentPromo,
  queryFn: () => apiRequest<{ enabled: boolean }>('/public/student-promo'),
  staleTime: 0,
  refetchOnWindowFocus: true,
  refetchInterval: 60_000,
}

export function listPublicBuildings(freshInventory = false): Promise<PublicBuildingLocation[]> {
  return apiRequest<PublicBuildingLocation[]>(freshInventory ? '/public/buildings/live-directory' : '/public/buildings')
}

export function listPublicLocations(): Promise<PublicLocation[]> {
  return apiRequest<PublicLocation[]>('/public/locations')
}

export interface FeaturedBuilding extends Pick<PublicBuildingSummary, 'id' | 'code' | 'name' | 'address' | 'district' | 'ward' | 'description'> {
  photoUrl?: string | null
  vacancyCount: number
  lowestPrice: number | null
}

export function listFeaturedBuildings(): Promise<FeaturedBuilding[]> {
  return apiRequest<FeaturedBuilding[]>('/public/buildings/featured')
}

export function getPublicFilters(): Promise<PublicFiltersView> {
  return apiRequest<PublicFiltersView>('/public/filters')
}

const roomViews = ['01-toan-canh', '02-goc-ngu', '03-bep', '04-nha-ve-sinh', '05-cua-so-view']
const photoRoots = new Map([
  ['DD01', '/images/dong-da'], ['CG01', '/images/cau-giay'], ['HM01', '/images/hoang-mai'],
])

export function buildingExterior(building: Pick<PublicBuildingSummary, 'photoUrl'>) {
  return building.photoUrl || '/images/rooms-hanoi-exterior.webp'
}

function photoDirectory(building: string | null | undefined, room: string, floor: number) {
  const root = building ? photoRoots.get(building) : undefined
  if (!root || floor < 2) return
  const slot = room.slice(-2)
  if (room === String(floor) + slot && /^0[1-4]$/.test(slot)) {
    return root + '/' + slot
  }
}

function isSample(url: string) {
  return /\/model-sample-[12](?:\.[a-z0-9]+)?(?:\?|$)/i.test(url)
}

function roomCover<T extends PublicRoomListItem | PublicUnavailableRoom>(room: T): T {
  const directory = photoDirectory(room.legacyOriginCode, room.code, room.floor)
  if (directory && (!room.imageUrl || isSample(room.imageUrl))) {
    return { ...room, imageUrl: directory + '/' + roomViews[0] + '.jpg' }
  }
  return room
}

export async function listPublicRooms(query: PublicRoomsQuery): Promise<ListPage<PublicRoomListItem>> {
  const page = await apiRequestPage<PublicRoomListItem>(listPath('/public/rooms', { ...query }))
  return { ...page, data: page.data.map(roomCover) }
}

export async function listSavedRooms(query: PublicRoomsQuery, ids: number[]): Promise<ListPage<PublicRoomListItem>> {
  const page = await apiRequestPage<PublicRoomListItem>(listPath('/public/rooms/saved', { ...query }), { method: 'POST', body: { ids } })
  return { ...page, data: page.data.map(roomCover) }
}

export async function listFeaturedRooms(): Promise<PublicRoomListItem[]> {
  return (await apiRequest<PublicRoomListItem[]>('/public/featured-rooms')).map(roomCover)
}

export function getPublicRoom(id: number): Promise<PublicRoomDetail>
export function getPublicRoom(id: number, includeInventory: true): Promise<PublicRoomDetail | PublicRentedRoomDetail>
export async function getPublicRoom(id: number, includeInventory = false): Promise<PublicRoomDetail | PublicRentedRoomDetail> {
  const room = await apiRequest<PublicRoomDetail | PublicRentedRoomDetail>(`/public/rooms/${id}${includeInventory ? '?includeInventory=true' : ''}`)
  const directory = photoDirectory(room.building.legacyOriginCode, room.code, room.floor)
  if (!directory) return room
  const uploaded = room.images.filter(image => !isSample(image.url))
  const images = uploaded.length ? uploaded : roomViews.map((name, index) => ({
    id: -(index + 1), sortOrder: index, url: directory + '/' + name + '.jpg',
  }))
  return { ...room, images }
}

export async function getPublicBuilding(id: number, includeInventory = false): Promise<PublicBuildingDetail> {
  const building = await apiRequest<PublicBuildingDetail>(`/public/buildings/${id}${includeInventory ? '?includeInventory=true' : ''}`)
  return withBuildingRoomCovers(building)
}

export async function getPublicBuildingInventory(code: string): Promise<PublicBuildingDetail> {
  return withBuildingRoomCovers(await apiRequest<PublicBuildingDetail>(`/public/buildings/by-code/${encodeURIComponent(code)}`))
}

function withBuildingRoomCovers(building: PublicBuildingDetail): PublicBuildingDetail {
  return { ...building, rooms: building.rooms.map(roomCover), unavailableRooms: building.unavailableRooms?.map(roomCover) }
}
