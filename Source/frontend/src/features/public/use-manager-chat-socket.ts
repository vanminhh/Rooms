import { useEffect, useEffectEvent, useState } from 'react'
import { io } from 'socket.io-client'
import { getAccessToken } from '../../shared/api'
import { MANAGER_HISTORY_REFETCH_MS } from './manager-chat'

declare const __CHAT_SOCKET_ORIGIN__: string
const CONNECT_TIMEOUT_MS = 5_000
export type ManagerChatConnection = 'connecting' | 'online' | 'offline'

export function useManagerChatSocket(conversationId: number | null, refresh: () => void, inboxRefresh?: () => void, scope?: string | false) {
  const [connection, setConnection] = useState<ManagerChatConnection>('connecting')
  const catchUp = useEffectEvent(refresh)
  const refreshInbox = useEffectEvent(() => inboxRefresh?.())
  const staff = inboxRefresh !== undefined

  useEffect(() => {
    if (scope === false) return
    const origin = typeof __CHAT_SOCKET_ORIGIN__ === 'string' ? __CHAT_SOCKET_ORIGIN__ : ''
    const socket = io(`${origin}/chat`, {
      autoConnect: false,
      timeout: CONNECT_TIMEOUT_MS,
      auth: callback => callback({ token: getAccessToken() }),
    })
    let active = true
    let joined = false
    let joining = false
    let joinRejected = false
    let generation = 0
    const offline = () => { if (active) setConnection('offline') }
    const initialTimeout = window.setTimeout(offline, CONNECT_TIMEOUT_MS)
    const incoming = (event: { conversationId: number }) => {
      if (active && event.conversationId === conversationId) catchUp()
    }
    const online = () => {
      window.clearTimeout(initialTimeout)
      setConnection('online')
    }
    const join = () => {
      if (conversationId === null) {
        online()
        catchUp()
        return
      }
      joining = true
      const attempt = ++generation
      socket.timeout(CONNECT_TIMEOUT_MS).emit('join', { conversationId }, (error: Error | null, reply?: { ok?: boolean; error?: string }) => {
        if (!active || !socket.connected || attempt !== generation) return
        joining = false
        if (error || !reply?.ok) {
          joinRejected = reply?.error === 'NOT_FOUND' || reply?.error === 'FORBIDDEN'
          if (!staff) socket.disconnect()
          offline()
        } else {
          joined = true
          online()
        }
        catchUp()
      })
    }
    socket.on('connect', join)
    socket.on('disconnect', () => {
      generation++
      joined = joining = joinRejected = false
      offline()
    })
    socket.on('connect_error', offline)
    socket.on('message', incoming)
    socket.on('read', incoming)
    if (staff) socket.on('conversation', () => { if (active) refreshInbox() })
    if (getAccessToken()) socket.connect()

    // Network interruptions auto-reconnect. Namespace denial and server-forced
    // disconnects need an explicit connect using the token refreshed by REST.
    const reconnect = window.setInterval(() => {
      if (!socket.active && getAccessToken()) socket.connect()
      else if (staff && socket.connected && conversationId !== null && !joined && !joining && !joinRejected) join()
    }, MANAGER_HISTORY_REFETCH_MS)
    return () => {
      active = false
      window.clearTimeout(initialTimeout)
      window.clearInterval(reconnect)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [conversationId, scope, staff])

  return connection
}
