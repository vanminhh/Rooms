import type { PublicBuildingDetail, PublicRoomListItem, PublicUnavailableRoom } from './api'
import type { ModelRoomStatus } from './model-catalog'

export type ModelListing = (PublicRoomListItem | PublicUnavailableRoom) & { modelStatus: ModelRoomStatus }

// Missing, reserved, or maintenance inventory is not evidence of a tenant.
export function modelListings(building?: Pick<PublicBuildingDetail, 'rooms' | 'unavailableRooms'>): ModelListing[] {
  if (!building) return []
  return [
    ...building.rooms.map(room => ({ ...room, modelStatus: 'available' as const })),
    ...(building.unavailableRooms ?? []).filter(room => room.status === 'Đang thuê')
      .map(room => ({ ...room, modelStatus: 'rented' as const })),
  ]
}

export function otherUnavailableRooms(building?: Pick<PublicBuildingDetail, 'unavailableRooms'>): PublicUnavailableRoom[] {
  return (building?.unavailableRooms ?? []).filter(room => room.status !== 'Đang thuê')
}

export function unavailableRoomLabel(status: PublicUnavailableRoom['status']) {
  return status === 'Đã cọc' ? 'building.room.reserved'
    : status === 'Bảo trì' ? 'building.room.maintenance' : 'building.room.unlisted'
}
