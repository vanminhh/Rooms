import type { ServiceUnit, WaterMode } from '@prisma/client';

export interface BuildingView {
  id: number;
  code: string;
  name: string;
  address: string;
  district: string;
  ward: string;
  waterMode: WaterMode;
  dueDays: number;
  managerId: number | null;
  manager: { id: number; fullName: string; isActive: boolean } | null;
  amenities: string[]; // catalog codes only (BLD-08)
  legacyAmenities: string[]; // old free text, for staff only, until they choose from the list
  description: string | null;
  floorCount: number | null;
  plannedRoomCount: number | null;
  internalNote: string | null;
  latitude: number | null;
  longitude: number | null;
  photoUrl: string | null;
  roomCount: number;
  isActive: boolean;
  pendingViewingCount: number;
  createdAt: string;
  updatedAt: string;
}

/** BLD-13: counts only; a preview never authorizes a later delete. */
export interface BuildingDeletionPreview {
  hasContractHistory: boolean;
  isActive: boolean;
  counts: {
    rooms: number;
    viewings: number;
    publicInquiries: number;
    tasks: number;
    announcements: number;
    meterReadings: number;
    chatConversations: number;
    roomImages: number;
    roomPrices: number;
    ratePlans: number;
    services: number;
    overrides: number;
    meterPhotos: number;
    chatPhotos: number;
    exteriorPhotos: number;
    privateTasks: number;
    inquiryTasksToStop: number;
    survivingTasksToDetach: number;
  };
}

export interface ServiceView {
  id: number;
  buildingId: number;
  name: string;
  unit: ServiceUnit;
  isActive: boolean;
  hasCurrentRate: boolean;
}
