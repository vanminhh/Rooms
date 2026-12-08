import { apiRequest, apiRequestPage, listPath } from '../../shared/api'
import type { Gender, Role } from '../auth/api'

// D-52, ACC-01..ACC-10: the Boss's account management (`/accounts`, Boss only).
export interface AccountRow {
  id: number
  phone: string
  email: string | null
  emailVerified: boolean
  fullName: string
  // ACC-12: derived by the BE (manager: building codes; tenant: building · room of open contracts), null shown as —
  place: string | null
}

export type LoginMethod = 'PASSWORD' | 'GOOGLE_ONLY' | 'PENDING_TENANT' | 'DELETED'

export interface AccountDetail extends Omit<AccountRow, 'place'> {
  role: Role
  isActive: boolean
  isDeleted: boolean
  loginMethod: LoginMethod
  googleLinked: boolean
  googleEmail: string | null
  mustChangePassword: boolean
  locale: string
  createdAt: string
  lastLoginAt: string | null
  contactPhone: string | null
  zaloUrl: string | null
  facebookUrl: string | null
  gender: Gender | null // ACC-15
  dateOfBirth: string | null // ACC-15, YYYY-MM-DD
  buildings: { id: number; code: string; name: string; isActive: boolean }[]
  contracts: { id: number; code: string; status: string; buildingName: string; roomCode: string }[]
  viewingCount: number
  canEdit: boolean
  canLock: boolean
  canDelete: boolean
  canResetPassword: boolean
}

export type AccountState = 'ACTIVE' | 'LOCKED' | 'DELETED'

export interface AccountListQuery {
  q?: string
  role?: Role
  state?: AccountState
  buildingId?: number
  page?: number
  limit?: number
}

// AUD-04 rows of the account's own history (entity 'user'); ids are BigInt sent as strings.
export interface HistoryEntry {
  id: string
  createdAt: string
  action: string
  actor: { id: number; fullName: string } | null
  before: unknown
  after: unknown
}

export const accountKeys = {
  all: ['accounts'] as const,
  list: (query: AccountListQuery) => ['accounts', 'list', query] as const,
  detail: (id: number) => ['accounts', 'detail', id] as const,
  history: (id: number) => ['accounts', 'history', id] as const,
}

export function listAccounts(query: AccountListQuery) {
  return apiRequestPage<AccountRow>(listPath('/accounts', { q: query.q || undefined, role: query.role, state: query.state, buildingId: query.buildingId, page: query.page, limit: query.limit }))
}

export function getAccount(id: number) {
  return apiRequest<AccountDetail>(`/accounts/${id}`)
}

export function updateAccount(id: number, body: {
  contactPhone?: string | null
  fullName?: string; phone?: string; email?: string | null; expectedEmail?: string | null; emailVerified?: boolean; isActive?: boolean; gender?: Gender | null; dateOfBirth?: string | null
}) {
  return apiRequest<AccountDetail>(`/accounts/${id}`, { method: 'PATCH', body })
}

export function deleteAccount(id: number) {
  return apiRequest<null>(`/accounts/${id}/delete`, { method: 'POST', body: {} })
}

// The temporary password is returned once; the caller must not keep it in a cache.
export function resetAccountPassword(id: number, temporaryPassword?: string) {
  return apiRequest<{ temporaryPassword: string }>(`/accounts/${id}/reset-password`, {
    method: 'POST', body: temporaryPassword === undefined ? {} : { temporaryPassword },
  })
}

// shortcut: shows the latest 100 entries of an account; add paging if one account ever has more.
export function listAccountHistory(id: number) {
  return apiRequestPage<HistoryEntry>(listPath('/audit-logs', { entity: 'user', entityId: id, limit: 100 }))
}

export function deleteHistoryEntry(id: number, logId: string) {
  return apiRequest<null>(`/accounts/${id}/history/${logId}`, { method: 'DELETE' })
}

export function clearAccountHistory(id: number) {
  return apiRequest<{ count: number }>(`/accounts/${id}/history`, { method: 'DELETE' })
}
