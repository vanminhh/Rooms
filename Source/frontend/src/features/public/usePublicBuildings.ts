import { useQuery } from '@tanstack/react-query'
import { listPublicBuildings, publicQueryKeys } from './api'
import type { PublicBuildingLocation } from './api'

export function usePublicBuildings(options?: { refetchInterval?: number; freshInventory?: boolean }) {
  const freshInventory = options?.freshInventory === true
  return useQuery({ queryKey: freshInventory ? [...publicQueryKeys.buildings, 'fresh-inventory'] : publicQueryKeys.buildings,
    queryFn: () => listPublicBuildings(freshInventory), refetchInterval: options?.refetchInterval })
}

export function publicBuildingAddress(building: Pick<PublicBuildingLocation, 'address' | 'ward' | 'district'>) {
  return [building.address, building.ward, building.district, 'Hà Nội'].filter(Boolean).join(', ')
}

export function mapEmbed(building: Pick<PublicBuildingLocation, 'latitude' | 'longitude'>, language: string) {
  if (building.latitude == null || building.longitude == null) return null
  return `https://www.google.com/maps?q=${building.latitude},${building.longitude}&hl=${language === 'en' ? 'en' : 'vi'}&z=16&output=embed`
}

export function mapDirections(building: Pick<PublicBuildingLocation, 'latitude' | 'longitude'>) {
  if (building.latitude == null || building.longitude == null) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${building.latitude},${building.longitude}`
}
