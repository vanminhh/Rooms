import { ApiError } from '../../shared/api'
import { allPages } from '../contracts/forms'
import { getPublicBuilding, listPublicRooms } from './api'
import type { PublicBuildingDetail } from './api'

// The public room list determines which buildings may appear (BLD-05). Recheck through
// PUB-02, since a building can lose its last public room between the two requests.
export async function listAreaBuildings(): Promise<PublicBuildingDetail[]> {
  const rooms = await allPages(page => listPublicRooms({ page, limit: 100 }))
  const ids = Array.from(new Set(rooms.map(room => room.buildingId)))
  const buildings = await Promise.all(ids.map(async id => {
    try {
      return await getPublicBuilding(id)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  }))
  return buildings.filter((item): item is PublicBuildingDetail => item !== null)
    .sort((a, b) => a.district.localeCompare(b.district, 'vi') || a.name.localeCompare(b.name, 'vi') || a.id - b.id)
}

export function searchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim()
}

export function matchAreaBuildings(buildings: PublicBuildingDetail[], district: string, search: string) {
  const words = searchText(search).split(/\s+/).filter(Boolean)
  return buildings.filter(building => {
    const address = searchText([building.name, building.code, building.address, building.ward, building.district].join(' '))
    return (!district || building.district === district) && words.every(word => address.includes(word))
  })
}

// District reference points from the approved map. Never use these points for street directions.
// New districts without a known point remain discoverable in the directory.
const districtCenters: Record<string, readonly [number, number]> = {
  'cau giay': [105.79109, 21.02935],
  'dong da': [105.82567, 21.01151],
  'hoang mai': [105.862511, 20.984068],
}

export function areaPins(buildings: PublicBuildingDetail[]) {
  const names = [...new Set(buildings.map(building => building.district))]
  return names.flatMap(district => {
    const center = districtCenters[searchText(district).replace(/^quan\s+/, '')]
    return center ? [{ district, center }] : []
  })
}

