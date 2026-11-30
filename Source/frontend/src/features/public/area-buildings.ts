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
