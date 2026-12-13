import { apiRequest, apiRequestPage, listPath } from '../../shared/api'
import type { BuildingSelection } from './building-selection'
import type { RoomImageAsset } from '../rooms/api'

export type WaterMode = 'PER_M3' | 'PER_PERSON'
export type ServiceUnit = 'ROOM' | 'PERSON' | 'VEHICLE'
export type BuildingSettingKey = 'bank_account' | 'contract_template' | 'default_contact'
export type BuildingSettingValue = Record<string, string | boolean | null>
export type BuildingSettings = Record<BuildingSettingKey, { source: 'BUILDING' | 'GLOBAL'; value: BuildingSettingValue | null }>
export type BuildingOverride = { key: BuildingSettingKey; value: BuildingSettingValue }

export interface BuildingManager {
  id: number
  fullName: string
  isActive: boolean
}

export interface BuildingView {
  id: number
  code: string
  name: string
  address: string
  district: string
  ward: string
  waterMode: WaterMode
  dueDays: number
  managerId: number | null
  manager: BuildingManager | null
  amenities: string[] // catalog codes (BLD-08)
  legacyAmenities: string[] // old free text, kept until staff clear it
  description: string | null
  isActive: boolean
  floorCount: number | null
  plannedRoomCount: number | null
  internalNote: string | null
  latitude: number | null
  longitude: number | null
  photoUrl: string | null
  roomCount: number
  pendingViewingCount: number
  createdAt: string
  updatedAt: string
}

export interface BuildingPlanningInput {
  floorCount?: number | null
  plannedRoomCount?: number | null
  internalNote?: string | null
}

export interface CreateBuildingInput extends BuildingPlanningInput {
  code: string
  name: string
  address: string
  district: string
  ward: string
  waterMode: WaterMode
  isActive?: boolean
  dueDays?: number
  managerId?: number | null
  amenities?: string[]
  description?: string | null
  services?: { name: string; unit: ServiceUnit; unitPrice?: number }[]
  utilityRates?: { kind: 'ELECTRIC' | 'WATER'; tiers: { tierNo: number; upTo: number | null; unitPrice: number }[] }[]
  settingOverrides?: BuildingOverride[]
  latitude?: number
  longitude?: number
  photo?: RoomImageAsset | null
}

export type UpdateBuildingInput = Partial<CreateBuildingInput> & { isActive?: boolean; expectedUpdatedAt?: string }

// BLD-02: a manager may edit only these two fields of his own buildings.
export interface BuildingNotesInput extends BuildingPlanningInput {
  amenities?: string[]
  legacyAmenities?: [] // the only accepted value: "Xóa tiện ích cũ"
  description?: string | null
}

export type BuildingSort = '-createdAt' | 'createdAt' | 'code' | '-code' | 'name' | '-name'

export interface BuildingListQuery {
  buildingId?: BuildingSelection
  includeInactive?: boolean
  page?: number
  limit?: number
  sort?: BuildingSort
}

// Query rule for every list filtered by building (SCOPE-02): a number is sent; 'all' and null send nothing.
// Shared with the managers and rooms APIs.
export function buildingIdQuery(selection: BuildingSelection | undefined): number | undefined {
  return typeof selection === 'number' ? selection : undefined
}

// Bodies are built field by field so unrelated form values are never sent; undefined fields are dropped by JSON.
function buildingBody(input: UpdateBuildingInput) {
  return {
    code: input.code,
    name: input.name,
    address: input.address,
    district: input.district,
    ward: input.ward,
    waterMode: input.waterMode,
    dueDays: input.dueDays,
    managerId: input.managerId,
    amenities: input.amenities,
    description: input.description,
    isActive: input.isActive,
    floorCount: input.floorCount,
    plannedRoomCount: input.plannedRoomCount,
    internalNote: input.internalNote,
    latitude: input.latitude,
    longitude: input.longitude,
    photo: input.photo,
    expectedUpdatedAt: input.expectedUpdatedAt,
  }
}

export function listBuildings(query: BuildingListQuery = {}) {
  return apiRequestPage<BuildingView>(listPath('/buildings', {
    buildingId: buildingIdQuery(query.buildingId),
    includeInactive: query.includeInactive,
    page: query.page,
    limit: query.limit,
    sort: query.sort,
  }))
}

export function createBuilding(input: CreateBuildingInput, idempotencyKey?: string) {
  return apiRequest<BuildingView>('/buildings', { method: 'POST', body: { ...buildingBody(input), services: input.services, utilityRates: input.utilityRates, settingOverrides: input.settingOverrides }, idempotencyKey })
}

export const getBuildingSettings = (id: number) => apiRequest<BuildingSettings>(`/buildings/${id}/settings`)
export const updateBuildingSetting = (id: number, entry: BuildingOverride) =>
  apiRequest<BuildingSettings>(`/buildings/${id}/settings`, { method: 'PATCH', body: entry })
export const resetBuildingSetting = (id: number, key: BuildingSettingKey) =>
  apiRequest<BuildingSettings>(`/buildings/${id}/settings/${key}`, { method: 'DELETE' })

export function updateBuilding(id: number, input: UpdateBuildingInput) {
  return apiRequest<BuildingView>(`/buildings/${id}`, { method: 'PATCH', body: buildingBody(input) })
}

export interface BuildingDeletionPreview {
  hasContractHistory: boolean
  isActive: boolean
  counts: { rooms: number; viewings: number; publicInquiries: number; tasks: number; announcements: number; meterReadings: number; chatConversations: number; roomImages: number;
    roomPrices: number; ratePlans: number; services: number; overrides: number; meterPhotos: number; chatPhotos: number; exteriorPhotos: number;
    privateTasks: number; inquiryTasksToStop: number; survivingTasksToDetach: number }
}
export type BuildingCleanupStatus = { buildingId: number; code: string; recheckAfter: string; meterPhotoCount: number }
export const getBuildingDeletionPreview = (id: number) => apiRequest<BuildingDeletionPreview>(`/buildings/${id}/deletion-preview`)
export const getBuildingDeletionCleanups = () => apiRequest<BuildingCleanupStatus[]>('/buildings/deletion-cleanups')
export const deleteBuilding = (id: number) => apiRequest<{ id: number; code: string; cleanupPending: boolean }>(`/buildings/${id}`, { method: 'DELETE' })

export function updateBuildingNotes(id: number, input: BuildingNotesInput) {
  return apiRequest<BuildingView>(`/buildings/${id}`, {
    method: 'PATCH',
    body: { amenities: input.amenities, legacyAmenities: input.legacyAmenities, description: input.description,
      floorCount: input.floorCount, plannedRoomCount: input.plannedRoomCount, internalNote: input.internalNote },
  })
}

export interface ServiceView {
  id: number
  buildingId: number
  name: string
  unit: ServiceUnit
  isActive: boolean
  hasCurrentRate: boolean
}

export type ServiceSort = 'id' | '-id' | 'name' | '-name'

export interface ServiceListQuery {
  buildingId?: BuildingSelection
  page?: number
  limit?: number
  sort?: ServiceSort
}

export function listServices(query: ServiceListQuery = {}) {
  return apiRequestPage<ServiceView>(listPath('/services', {
    buildingId: buildingIdQuery(query.buildingId),
    page: query.page,
    limit: query.limit,
    sort: query.sort,
  }))
}

export function createService(input: { buildingId: number; name: string; unit: ServiceUnit }) {
  return apiRequest<ServiceView>('/services', {
    method: 'POST',
    body: { buildingId: input.buildingId, name: input.name, unit: input.unit },
  })
}

// Services are soft-deleted with isActive=false; the unit is fixed after creation.
export function updateService(id: number, input: { name?: string; isActive?: boolean }) {
  return apiRequest<ServiceView>(`/services/${id}`, {
    method: 'PATCH',
    body: { name: input.name, isActive: input.isActive },
  })
}
