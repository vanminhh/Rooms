import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MANAGER_HISTORY_REFETCH_MS } from './manager-chat'
import { getStaffChatInbox, staffInboxKey } from './staff-chat'
import { useManagerChatSocket } from './use-manager-chat-socket'
import type { ManagerChatConnection } from './use-manager-chat-socket'

export interface StaffChatContext {
  scope: string
  connection: ManagerChatConnection
}

export function useStaffChat(scope: string, enabled: boolean, conversationId: number | null) {
  const client = useQueryClient()
  const key = staffInboxKey(scope)
  const refreshInbox = () => { void client.invalidateQueries({ queryKey: key }) }
  const connection = useManagerChatSocket(conversationId, () => {
    refreshInbox()
    if (conversationId !== null) void client.invalidateQueries({ queryKey: ['staff-chat', scope, 'messages', conversationId] })
  }, refreshInbox, enabled && scope)
  const badge = useQuery({
    queryKey: [...key, 'badge'],
    queryFn: async ({ signal }) => (await getStaffChatInbox({ page: 1, limit: 1 }, signal)).unreadCount,
    enabled, retry: false, gcTime: 0,
    // A lease transfer or scope change can remove a thread without a chat event.
    refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  return { connection, unread: enabled && badge.isSuccess ? badge.data : 0 }
}
