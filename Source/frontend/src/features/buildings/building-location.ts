export interface BuildingPoint { latitude: number; longitude: number }
export interface BuildingSearchResult extends BuildingPoint { normalizedAddress?: string; mapWard?: string }

declare const __GEOAPIFY_API_KEY__: string | undefined

export function geoapifyApiKey(): string {
  return typeof __GEOAPIFY_API_KEY__ === 'string' ? __GEOAPIFY_API_KEY__.trim() : ''
}

// BLD-12: geocoding uses the same provider as the map and stays within Vietnam.
export async function findBuildingPoint(address: string): Promise<BuildingSearchResult | null> {
  const key = geoapifyApiKey()
  if (!key) throw new Error('Geoapify is not configured')
  const query = new URLSearchParams({ text: address, format: 'json', filter: 'countrycode:vn', lang: 'vi', limit: '1', apiKey: key })
  const response = await fetch(`https://api.geoapify.com/v1/geocode/search?${query}`, { signal: AbortSignal.timeout(6000) })
  if (!response.ok) throw new Error('Geoapify geocoding unavailable')
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object' || !('results' in data) || !Array.isArray(data.results)) throw new Error('Invalid Geoapify response')
  const first = data.results[0] as { country_code?: unknown; lat?: unknown; lon?: unknown; housenumber?: unknown;
    street?: unknown; suburb?: unknown; district?: unknown } | undefined
  if (!first) return null
  if (first.country_code !== 'vn' || typeof first.lat !== 'number' || typeof first.lon !== 'number') return null
  const point = validPoint(first.lat, first.lon)
  if (!point) return null
  const house = typeof first.housenumber === 'string' ? first.housenumber.trim() : ''
  const street = typeof first.street === 'string' ? first.street.trim() : ''
  // A street-only match must not silently erase a house number supplied by the Boss.
  const normalizedAddress = street && (house || !/\d/u.test(address)) ? [house, street].filter(Boolean).join(' ') : ''
  const ward = [first.suburb, first.district].flatMap(item => {
    if (typeof item !== 'string' || !item.trim()) return []
    const text = item.trim()
    // Names such as “Cầu Giấy” may be an old district as well as a new ward.
    return /^(phường|xã)\s/iu.test(text) ? [text] : []
  })[0]
  return { ...point, ...(normalizedAddress ? { normalizedAddress } : {}), ...(ward ? { mapWard: ward } : {}) }
}

function validPoint(latitude: number, longitude: number): BuildingPoint | null {
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? { latitude, longitude } : null
}
