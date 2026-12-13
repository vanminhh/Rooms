import type { RoomTypeLabel } from '@prisma/client';
import type { RoomStatus } from './rooms.types.js';

export type PublicRoomType = 'STUDIO' | 'LOFT' | 'ONE_BEDROOM' | 'TWO_BEDROOM';

export interface PublicFiltersView {
  amenities: { code: string; label: string; labelEn: string }[];
  roomTypes: { code: string; label: string; labelEn: string }[];
}

export interface PublicRoomListItem {
  id: number;
  code: string;
  floor: number;
  areaM2: number;
  price: number; // never null (ROOM-05)
  maxOccupants: number;
  buildingId: number;
  buildingCode: string;
  legacyOriginCode: string | null;
  buildingName: string;
  district: string;
  ward: string;
  imageUrl: string | null; // image with the smallest sort_order
  roomTypes: RoomTypeLabel[];
  roomType: PublicRoomType | null; // ROOM-10: null = chưa nhập
  hasBalcony: boolean | null;
  hasWindow: boolean | null;
  petsAllowed: boolean | null;
  buildingAmenities: string[]; // catalog codes only (BLD-08); old free text never leaves staff
}

export interface PublicRateTier { tierNo: number; upTo: number | null; unitPrice: number }

export interface PublicUnavailableRoom extends Omit<PublicRoomListItem, 'price'> {
  price: number | null;
  status: Exclude<RoomStatus, 'Trống'> | 'Chưa mở thuê';
}

export interface PublicRateView {
  kind: 'ELECTRIC' | 'WATER' | 'SERVICE';
  serviceId: number | null;
  serviceName: string | null;
  unit: 'ROOM' | 'PERSON' | 'VEHICLE' | null; // null for ELECTRIC and WATER
  effectiveFrom: string; // YYYY-MM-DD (API-06)
  tiers: PublicRateTier[];
}

export interface PublicRates {
  electric: PublicRateView | null;
  water: PublicRateView | null;
  services: PublicRateView[];
}

export interface PublicEstimate {
  items: { label: string; amount: number }[]; // "Giá thuê", "Wifi", "Nước (1 người)", …
  missing: string[]; // "chưa gồm: <tên> (chưa có giá)"
  meteredNote: string; // "chưa gồm điện, nước – tính theo đồng hồ của phòng"
}

export interface PublicBuildingSummary {
  id: number;
  code: string;
  legacyOriginCode: string | null;
  name: string;
  address: string;
  district: string;
  ward: string;
  waterMode: 'PER_M3' | 'PER_PERSON';
  amenities: string[];
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  photoUrl: string | null;
}

export interface PublicRoomDetail {
  id: number;
  code: string;
  floor: number;
  areaM2: number;
  maxOccupants: number;
  furniture: string[];
  description: string | null;
  roomTypes: RoomTypeLabel[];
  roomType: PublicRoomType | null;
  hasBalcony: boolean | null;
  hasWindow: boolean | null;
  petsAllowed: boolean | null;
  price: number;
  deposit: number; // = price (ROOM-08)
  monthlyEstimate: number; // ROOM-08 / A-05, đồng nguyên
  estimate: PublicEstimate;
  images: { id: number; url: string; sortOrder: number }[];
  building: PublicBuildingSummary;
  rates: PublicRates;
  upcomingRates: PublicRateView[]; // effectiveFrom > today (PUB-03)
  contact: { phone: string; zaloUrl: string | null; facebookUrl: string | null } | null;
}

export interface PublicBuildingDetail extends PublicBuildingSummary {
  floorCount: number | null;
  contact: PublicRoomDetail['contact'];
  rates: PublicRates;
  upcomingRates: PublicRateView[];
  rooms: PublicRoomListItem[]; // public rooms only, price ascending
  unavailableRooms?: PublicUnavailableRoom[]; // included only for the building's full room list
}

export interface PublicRentedRoomDetail extends Omit<PublicRoomDetail, 'price' | 'deposit' | 'monthlyEstimate' | 'estimate'> {
  price: number | null;
  status: 'Đang thuê';
}
