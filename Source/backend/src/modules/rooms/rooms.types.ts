import type { RoomTypeLabel } from '@prisma/client';
export type RoomStatus = 'Đang thuê' | 'Đã cọc' | 'Bảo trì' | 'Trống';

export interface RoomImageView {
  id: number;
  roomId: number;
  publicId: string;
  url: string;
  sortOrder: number;
}

export interface RoomView {
  id: number;
  buildingId: number;
  code: string;
  floor: number;
  areaM2: number;
  price: number | null;
  maxOccupants: number;
  furniture: string[];
  description: string | null;
  internalNote: string | null;
  roomTypes: RoomTypeLabel[];
  roomType: 'STUDIO' | 'LOFT' | 'ONE_BEDROOM' | 'TWO_BEDROOM' | null; // ROOM-10: null = chưa nhập
  hasBalcony: boolean | null;
  hasWindow: boolean | null;
  petsAllowed: boolean | null;
  underMaintenance: boolean;
  isActive: boolean;
  status: RoomStatus;
  images: RoomImageView[];
  pendingViewingCount?: number;
}

export interface RoomGridItem extends Omit<RoomView, 'furniture' | 'description' | 'internalNote' | 'images' | 'roomType' | 'hasBalcony' | 'hasWindow' | 'petsAllowed'> {
  pendingProposal: null | { id: number; price: number; effectiveFrom: string; expired: boolean };
  imageCount: number;
  preview: { imageUrl: string | null; hasBalcony: boolean | null; hasWindow: boolean | null; furniture: string[] };
  // Current HOLD/ACTIVE contract's signer and people not yet moved out; null when the room has none.
  occupancy: null | { contractId: number; contractStatus: 'HOLD' | 'ACTIVE'; signerName: string | null; signerPhone: string | null; occupantCount: number };
}
