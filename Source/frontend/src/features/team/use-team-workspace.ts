import { useEffect, useState } from 'react'
import { queryOptions, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { getAccessToken } from '../../shared/api'
import { accessDenied } from '../public/manager-chat'
import { getThreads, listTasks, teamKeys, type TaskFilter, type TeamMessage } from './team-api'

declare const __CHAT_SOCKET_ORIGIN__: string
export const TEAM_REFRESH_MS = 15_000
export type TeamConnection = 'connecting' | 'online' | 'offline'

export function threadsQuery(scope: string) {
  const queryKey = teamKeys.threads(scope)
  return queryOptions({
    queryKey, queryFn: async ({ signal, client }) => {
      try {
        return await getThreads(signal)
      } catch (error) {
        // A later network failure must not restore a list the server already denied.
        if (!signal.aborted && error instanceof Error && accessDenied(error)) {
          client.setQueryData(queryKey, { threads: [] })
        }
        throw error
      }
    },
    staleTime: 5_000, gcTime: 0, retry: false,
    // A removed member receives no socket event. Reconcile the visible threads even while connected.
    refetchInterval: TEAM_REFRESH_MS,
  })
}
export function tasksQuery(scope: string, filter: TaskFilter) {
  return queryOptions({
    queryKey: teamKeys.list(scope, filter), queryFn: ({ signal }) => listTasks(filter, signal),
    staleTime: 5_000, gcTime: 0, retry: false, refetchInterval: TEAM_REFRESH_MS,
  })
}

// The gateway authenticates the account and pushes all visible threads without a client join.
function useTeamSocket(scope: string, enabled: boolean) {
  const client = useQueryClient()
  const [connection, setConnection] = useState<TeamConnection>('connecting')
  useEffect(() => {
    if (!enabled) return
    const origin = typeof __CHAT_SOCKET_ORIGIN__ === 'string' ? __CHAT_SOCKET_ORIGIN__ : ''
    const socket = io(`${origin}/team`, {
      autoConnect: false, timeout: 5_000, auth: cb => cb({ token: getAccessToken() }),
    })
    const offline = () => setConnection('offline')
    const timeout = window.setTimeout(offline, 5_000)
    let disposed = false
    function refresh(queryKey: QueryKey) {
      // An invalidation can join the first GET while it still holds a pre-event snapshot.
      const firstLoads = client.getQueryCache().findAll({ queryKey, type: 'active',
        predicate: query => query.state.data === undefined && query.state.fetchStatus === 'fetching' })
      void client.invalidateQueries({ queryKey }).then(() => {
        if (disposed) return
        for (const query of firstLoads) {
          void client.refetchQueries({ queryKey: query.queryKey, exact: true, type: 'active' }, { cancelRefetch: false })
        }
      })
    }
    const threads = () => refresh(teamKeys.threads(scope))
    function change(message: TeamMessage) {
      threads()
      refresh(teamKeys.messages(scope, message.threadId))
      if (message.kind === 'BOT' && message.payload?.type === 'viewing_assigned') {
        refresh(['viewings'])
        refresh(['viewing-times'])
        refresh(['dashboard'])
      }
      if (message.kind === 'BOT' && message.payload?.type === 'public_inquiry') {
        refresh(['dashboard'])
        refresh(['public-inquiries'])
      }
      if (message.kind !== 'TEXT') {
        refresh(teamKeys.tasks(scope))
        refresh(teamKeys.members(scope))
      }
    }
    socket.on('connect', () => {
      window.clearTimeout(timeout)
      setConnection('online')
      refresh(teamKeys.root(scope))
    })
    socket.on('message', change)
    socket.on('proposal', change)
    socket.on('read', threads)
    socket.on('bot-name', threads)
    socket.on('disconnect', offline)
    socket.on('connect_error', offline)
    if (getAccessToken()) socket.connect()
    const retry = window.setInterval(() => {
      if (!socket.active && getAccessToken()) socket.connect()
    }, TEAM_REFRESH_MS)
    return () => {
      disposed = true
      window.clearTimeout(timeout)
      window.clearInterval(retry)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [client, enabled, scope])
  return connection
}

export function useTeamWorkspace(scope: string, userId: number | undefined, enabled: boolean) {
  const connection = useTeamSocket(scope, enabled)
  const threads = useQuery({ ...threadsQuery(scope), enabled })
  const own = useQuery({ ...tasksQuery(scope, { assigneeId: userId }), enabled: enabled && userId !== undefined })
  const unread = threads.isSuccess ? threads.data.threads.reduce((sum, thread) => sum + thread.unread, 0) : 0
  const open = own.isSuccess ? own.data.tasks.filter(t => t.assigneeId === userId && (t.overdue || t.group === 'today' && !t.doneToday)).length : 0
  return { connection, unread, open }
}
