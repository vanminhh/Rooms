export interface BuildingPoint { latitude: number; longitude: number }

// Nominatim is called only by an explicit search, with at least one second between requests.
export async function findBuildingPoint(address: string): Promise<BuildingPoint | null> {
  const query = new URLSearchParams({ q: address, format: 'jsonv2', countrycodes: 'vn', limit: '1', 'accept-language': 'vi' })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`)
  if (!response.ok) throw new Error('Không thể tìm địa chỉ trên bản đồ.')
  const data: unknown = await response.json()
  const first = Array.isArray(data) ? data[0] as { lat?: unknown; lon?: unknown } | undefined : undefined
  if (!first || typeof first.lat !== 'string' || typeof first.lon !== 'string') return null
  const latitude = Number(first.lat), longitude = Number(first.lon)
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? { latitude, longitude } : null
}
