import type { RoomType, RoomTypeLabel } from '@prisma/client';

// Only used when creating rooms in the presentation inventory.
export function sampleRoomLabels(type: RoomType | null, code: string): RoomTypeLabel[] {
  if (type === null) return [];
  if (type === 'LOFT') return ['HOUSING', 'LOFT'];
  if (type === 'STUDIO') return ['STUDIO', /[02468]$/.test(code) ? 'APARTMENT' : 'HOUSING'];
  return ['APARTMENT'];
}
