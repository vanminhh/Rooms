import { apiRequest, apiRequestPage, listPath } from '../../shared/api'

export const serviceKeys = ['cleaning', 'drains', 'curtains', 'mattress', 'furniture'] as const
export type ServiceKey = typeof serviceKeys[number]
export type ServiceInquiryStatus = 'NEW' | 'CONTACTED' | 'DONE'
export interface ServiceInquiryInput {
  serviceKey: ServiceKey
  customerName: string
  phone: string
  buildingCode: string
  roomCode: string
  note: string
}
export interface ServiceInquiryRow {
  id: number
  serviceKey: ServiceKey
  customerName: string
  phone: string
  roomLabel: string
  note: string
  status: ServiceInquiryStatus
  createdAt: string
  contactedAt: string | null
  completedAt: string | null
  building: { id: number; code: string; name: string }
}
export function createServiceInquiry(body: ServiceInquiryInput) {
  return apiRequest<{ received: boolean; reference: number }>('/public/service-inquiries', { method: 'POST', body })
}
export function listServiceInquiries(query: { buildingId?: number; status?: ServiceInquiryStatus; page: number }) {
  return apiRequestPage<ServiceInquiryRow>(listPath('/service-inquiries', query))
}
export function updateServiceInquiry(id: number, expectedStatus: ServiceInquiryStatus, status: 'CONTACTED' | 'DONE') {
  return apiRequest<ServiceInquiryRow>(`/service-inquiries/${id}`, { method: 'PATCH', body: { expectedStatus, status } })
}
