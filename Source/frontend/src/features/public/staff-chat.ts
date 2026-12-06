import { apiRequestPage } from '../../shared/api'
import { STAFF_CHAT_PATH } from './manager-chat'
import type { ManagerConversation } from './manager-chat'

export const STAFF_CHAT_ROUTE = '/ql/tin-nhan'

export interface StaffChatContract {
  id: number
  roomId: number
  status: 'ACTIVE' | 'HOLD'
  termMonths: number
  endDate: string
}

export interface StaffConversation extends ManagerConversation {
  tenantName: string
  lastBody: string | null
  lastHasImage: boolean
  canChat: boolean
  contract?: StaffChatContract | null
}

export interface StaffChatFilters {
  page: number
  limit: number
  buildingId?: number
  unread?: boolean
}

export type StaffConversationDetails = Pick<StaffConversation, 'id' | 'buildingId' | 'buildingName' | 'roomCode' | 'tenantName' | 'unread' | 'canChat' | 'purgeAt' | 'contract'>

export const staffInboxKey = (scope: string) => ['staff-chat', scope, 'inbox'] as const

export function staffChatId(search: string): number | null {
  const id = new URLSearchParams(search).get('c') ?? ''
  return /^\d{1,10}$/.test(id) && Number(id) > 0 && Number(id) <= 2_147_483_647 ? Number(id) : null
}

export async function getStaffChatInbox({ page, limit, buildingId, unread }: StaffChatFilters, signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (buildingId !== undefined) params.set('buildingId', String(buildingId))
  if (unread) params.set('unread', 'true')
  const result = await apiRequestPage<StaffConversation>(`${STAFF_CHAT_PATH}?${params}`, { signal })
  const meta: typeof result.meta & { unreadCount?: number } = result.meta
  return { ...result, unreadCount: meta.unreadCount ?? 0 }
}

// The inbox API has no single-conversation metadata route or building facets.
// Resolve both from the unfiltered pages in the caller's server-authorized scope.
export async function getStaffChatDirectory(signal?: AbortSignal): Promise<StaffConversationDetails[]> {
  const directory: StaffConversationDetails[] = []
  const limit = 100
  for (let page = 1; ; page++) {
    const { data, meta } = await getStaffChatInbox({ page, limit }, signal)
    for (const { id, buildingId, buildingName, roomCode, tenantName, unread, canChat, purgeAt, contract } of data) {
      directory.push({ id, buildingId, buildingName, roomCode, tenantName, unread, canChat, purgeAt, contract })
    }
    if (page * limit >= meta.total || data.length === 0) return directory
  }
}
