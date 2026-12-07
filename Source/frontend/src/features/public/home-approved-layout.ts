import { haDongModel, thanhXuanModel, type ModelBuildingId, type ModelRoom } from './model-catalog.ts'

export type ApprovedLayer = 'exterior' | 'ground' | 'typical'
export const approvedFloorBase = [0, 3.66, 6.54, 9.42, 12.3, 15.18, 18.06] as const

export function approvedLayer(floor: number | null): ApprovedLayer | null {
  if (floor === 0) return null
  return floor === null ? 'exterior' : floor === 1 ? 'ground' : 'typical'
}

export function hasApprovedRoomPosition(building: ModelBuildingId, room: ModelRoom) {
  const illustration = building === 'ha-dong' ? haDongModel : building === 'thanh-xuan' ? thanhXuanModel : undefined
  if (illustration) return illustration.rooms.some(slot => slot.floor === room.floor && slot.code === room.code)
  return room.floor > 1 || (building === 'HM02' && room.floor === 1 && room.code === '101')
}

export function approvedRoomFootprint(building: ModelBuildingId, room: ModelRoom) {
  if (!hasApprovedRoomPosition(building, room)) return null
  if (building === 'thanh-xuan') return { x: 0, z: 0, width: 5.8, depth: 9.2 }
  if (building === 'ha-dong') return { x: (room.col - 1) * 6.1, z: 0, width: 5.94, depth: 6.35 }
  if (room.floor === 1) return { x: -3.66, z: .76, width: 3.08, depth: 6.7 }
  const rear = room.row === 1
  const left = room.col === 0
  const width = building === 'DD01' && left ? (rear ? 2.56 : 3.8) : rear && building !== 'DD01' ? 3.8 : 5.1
  const x = (left ? -1 : 1) * (5.24 - width / 2)
  return { x, z: rear ? -2.42 : 2.42, width, depth: 3.4 }
}
