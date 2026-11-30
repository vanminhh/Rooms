import type { RoomGridItem } from './api'

// Both staff room pickers preserve the API's floor and room order within each building.
export function groupRooms(rooms: RoomGridItem[], by: 'floor' | 'buildingId') {
  const groups = new Map<number, RoomGridItem[]>()
  for (const room of rooms) {
    const group = groups.get(room[by])
    if (group) group.push(room)
    else groups.set(room[by], [room])
  }
  return [...groups]
}
