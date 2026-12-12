import { apiRequest } from '../../shared/api'
import { assertRoomImageFile, uploadToCloudinary } from '../rooms/upload'
import type { SignedUpload } from '../rooms/upload'
import type { RoomImageAsset } from '../rooms/api'

// BLD-12/FILE-01: validate before signing; a building id does not exist yet in the wizard.
export async function uploadBuildingImage(file: File): Promise<RoomImageAsset> {
  assertRoomImageFile(file)
  const signed = await apiRequest<SignedUpload>('/files/sign', { method: 'POST', body: { purpose: 'BUILDING_IMAGE' } })
  return uploadToCloudinary(signed, file)
}
