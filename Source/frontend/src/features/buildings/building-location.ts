export interface BuildingPoint { latitude: number; longitude: number }

// Both services use OpenStreetMap data and are called only for an explicit search.
export async function findBuildingPoint(address: string): Promise<BuildingPoint | null> {
  const query = new URLSearchParams({ q: address, format: 'jsonv2', countrycodes: 'vn', limit: '1', 'accept-language': 'vi' })
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`, { signal: AbortSignal.timeout(6000) })
    if (!response.ok) throw new Error('Nominatim unavailable')
    const data: unknown = await response.json()
    if (!Array.isArray(data)) throw new Error('Invalid Nominatim response')
    const first = data[0] as { lat?: unknown; lon?: unknown } | undefined
    if (!first || typeof first.lat !== 'string' || typeof first.lon !== 'string') return null
    return validPoint(Number(first.lat), Number(first.lon))
  } catch {
    const fallback = new URLSearchParams({ q: address, countrycode: 'VN', limit: '1' })
    const response = await fetch(`https://photon.komoot.io/api/?${fallback}`, { signal: AbortSignal.timeout(6000) })
    if (!response.ok) throw new Error('Không thể tìm địa chỉ trên bản đồ.')
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('features' in data) || !Array.isArray(data.features)) throw new Error('Invalid Photon response')
    const first = data.features[0] as { properties?: { countrycode?: unknown }; geometry?: { type?: unknown; coordinates?: unknown } } | undefined
    if (first?.properties?.countrycode !== 'VN' || first.geometry?.type !== 'Point' || !Array.isArray(first.geometry.coordinates)) return null
    const [longitude, latitude] = first.geometry.coordinates
    return typeof latitude === 'number' && typeof longitude === 'number' ? validPoint(latitude, longitude) : null
  }
}

function validPoint(latitude: number, longitude: number): BuildingPoint | null {
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? { latitude, longitude } : null
}
