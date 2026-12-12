import { useQuery } from '@tanstack/react-query'
import { listPublicBuildings, publicQueryKeys } from './api'
import type { PublicBuildingLocation } from './api'

export function usePublicBuildings() {
  return useQuery({ queryKey: publicQueryKeys.buildings, queryFn: listPublicBuildings })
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
