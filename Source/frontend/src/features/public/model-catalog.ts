// Geometry slots in the owner's v14 model. Availability and prices come from the public catalog.
export type ModelBuildingId = 'DD01' | 'HM02' | 'CG03' | 'ha-dong' | 'thanh-xuan'
const modelByBuilding: Readonly<Record<string, ModelBuildingId>> = {
  DD01: 'DD01', HM01: 'HM02', CG01: 'CG03', HD01: 'ha-dong', TX01: 'thanh-xuan',
}
export function modelIdForBuilding(code: string): ModelBuildingId | null { return modelByBuilding[code] ?? null }
export function buildingCodeForModel(id: ModelBuildingId): string | null {
  return Object.entries(modelByBuilding).find(([, model]) => model === id)?.[0] ?? null
}
export type ModelSide = 'iso' | 'front' | 'right' | 'back' | 'left' | 'top'
export type ModelRoomStatus = 'available' | 'rented'
export type ModelRoom = { id: string; code: string; floor: number; row: number; col: number; assetSlot?: string }
export type ModelBuilding = {
  id: ModelBuildingId
  district: string
  floors: number
  rooms: ModelRoom[]
}
type LegacyBuilding = ModelBuilding & { style: 'lang-ha' | 'hoang-mai' | 'duy-tan'; cols: number }
type IllustratedBuilding = ModelBuilding & { code: string }

// UI-21: these former ground-floor rooms have no place in the building explorer.
export function isHiddenGroundModelRoom(buildingId: ModelBuildingId | null, room: Pick<ModelRoom, 'floor' | 'code'>) {
  return (buildingId === 'CG03' || buildingId === 'DD01')
    && room.floor === 1 && (room.code === '101' || room.code === '102')
}

function roomSlots(building: ModelBuildingId, floors: number, groundFloorRooms: number): ModelRoom[] {
  const slots: ModelRoom[] = []
  for (let floor = 1; floor <= floors; floor++) {
    const count = floor === 1 ? groundFloorRooms : 4
    for (let position = 0; position < count; position++) {
      const code = String(floor) + String(position + 1).padStart(2, '0')
      const columns = floor === 1 ? 1 : 2
      slots.push({ id: building + '-' + code, code, floor, row: Math.floor(position / columns), col: position % columns })
    }
  }
  return slots
}

export const modelBuildings: LegacyBuilding[] = [
  { id: 'DD01', district: 'Đống Đa', style: 'lang-ha', cols: 2, floors: 4, rooms: roomSlots('DD01', 4, 0) },
  { id: 'HM02', district: 'Hoàng Mai', style: 'hoang-mai', cols: 2, floors: 6, rooms: roomSlots('HM02', 6, 1) },
  { id: 'CG03', district: 'Cầu Giấy', style: 'duy-tan', cols: 2, floors: 6, rooms: roomSlots('CG03', 6, 0) },
]

export const haDongModel: IllustratedBuilding = {
  id: 'ha-dong',
  code: 'HD01',
  district: 'Hà Đông',
  floors: 1,
  rooms: Array.from('ABC', (assetSlot, col) => ({ id: 'ha-dong-' + assetSlot, code: String(101 + col), assetSlot, floor: 1, row: 0, col })),
}

export const thanhXuanModel: IllustratedBuilding = {
  id: 'thanh-xuan', code: 'TX01', district: 'Thanh Xuân', floors: 5,
  rooms: Array.from('ABCDE', (assetSlot, index) => ({ id: 'thanh-xuan-' + assetSlot, code: String(101 + index), assetSlot, floor: index + 1, row: 0, col: 0 })),
}

export function findModelBuilding(id: string | null) {
  if (id === thanhXuanModel.id) return thanhXuanModel
  return id === haDongModel.id ? haDongModel : modelBuildings.find(building => building.id === id)
}
