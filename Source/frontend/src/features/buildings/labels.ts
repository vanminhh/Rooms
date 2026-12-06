import { staffText } from '../../shared/i18n/staff'
import type { BuildingManager, ServiceUnit, WaterMode } from './api'

export const waterModeLabels: Record<WaterMode, string> = {
  PER_M3: 'Theo đồng hồ (m³)',
  PER_PERSON: 'Theo số người',
}

export const serviceUnitLabels: Record<ServiceUnit, string> = {
  ROOM: 'Theo phòng',
  PERSON: 'Theo người',
  VEHICLE: 'Theo xe',
}

export const serviceBillingUnits: Record<ServiceUnit, string> = { ROOM: '/ phòng / kỳ', PERSON: '/ người / kỳ', VEHICLE: '/ xe / kỳ' }

// A locked manager stays on his building until Boss assigns another one (BLD-06), so the name is still shown.
export function managerText(manager: BuildingManager | null): string {
  if (!manager) return staffText('Chưa có quản lý')
  return manager.isActive ? manager.fullName : `${manager.fullName}${staffText(" (đã khóa)")}`
}
