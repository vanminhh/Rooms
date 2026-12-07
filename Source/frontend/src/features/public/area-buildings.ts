import { ApiError } from '../../shared/api'
import { allPages } from '../contracts/forms'
import { getPublicBuilding, getPublicBuildingInventory, listPublicRooms } from './api'
import type { PublicBuildingDetail } from './api'
import { publicBuildingLocations } from './building-locations'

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

// By code, so a building with no vacancies can still show its rented rooms.
export async function listModelBuildings(): Promise<PublicBuildingDetail[]> {
  const result = await Promise.all(publicBuildingLocations.map(async ({ code }) => {
    try { return await getPublicBuildingInventory(code) } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  }))
  return result.filter((building): building is PublicBuildingDetail => building !== null)
}
