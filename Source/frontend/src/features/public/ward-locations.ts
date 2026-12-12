import type { PublicLocation } from './api'

// The API still groups by historical district for old links. Merge those groups
// so public controls can filter old and current addresses by ward alone.
export function wardLocations(locations: PublicLocation[]) {
  const counts = new Map<string, number>()
  for (const location of locations) {
    for (const item of location.wards) {
      if (item.ward) counts.set(item.ward, (counts.get(item.ward) ?? 0) + item.roomCount)
    }
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b, 'vi'))
    .map(([ward, roomCount]) => ({ ward, roomCount }))
}
