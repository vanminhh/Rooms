import { publicBuildingLocations } from './building-locations'

export const districtImages: Record<string, string> = {
  ...Object.fromEntries(publicBuildingLocations.map(building => [building.name, building.exterior])),
  'Đống Đa': '/images/area-lang-ha.webp',
  'Ba Đình': '/images/area-ba-dinh.webp',
  'Cầu Giấy': '/images/area-cau-giay.webp',
}
