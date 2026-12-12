import { ApiError } from '../../shared/api'
import { getPublicBuilding, getPublicBuildingInventory, listPublicBuildings } from './api'
import type { PublicBuildingDetail, PublicBuildingLocation } from './api'

// PUB-08: active buildings appear even before they have a rentable room.
export async function listAreaBuildings(): Promise<PublicBuildingDetail[]> {
  const locations = await listPublicBuildings()
  const buildings = await Promise.all(locations.map(async ({ id }) => {
    try {
      return await getPublicBuilding(id, true)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  }))
  return buildings.filter((item): item is PublicBuildingDetail => item !== null)
    .sort((a, b) => a.district.localeCompare(b.district, 'vi') || a.name.localeCompare(b.name, 'vi') || a.id - b.id)
}

// By code, so a building with no vacancies can still show its rented rooms.
export async function listModelBuildings(locations: PublicBuildingLocation[]): Promise<PublicBuildingDetail[]> {
  const result = await Promise.all(locations.map(async ({ code }) => {
    try { return await getPublicBuildingInventory(code) } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  }))
  return result.filter((building): building is PublicBuildingDetail => building !== null)
}
