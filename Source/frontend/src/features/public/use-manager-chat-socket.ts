import { useEffect, useEffectEvent, useState } from 'react'
import { io } from 'socket.io-client'
import { getAccessToken } from '../../shared/api'
import { MANAGER_HISTORY_REFETCH_MS } from './manager-chat'

declare const __CHAT_SOCKET_ORIGIN__: string
const CONNECT_TIMEOUT_MS = 5_000

export function useManagerChatSocket(conversationId: number, refresh: () => void) {
  const [connection, setConnection] = useState<'connecting' | 'online' | 'offline'>('connecting')
  const catchUp = useEffectEvent(refresh)

  useEffect(() => {
    const origin = typeof __CHAT_SOCKET_ORIGIN__ === 'string' ? __CHAT_SOCKET_ORIGIN__ : ''
    const socket = io(`${origin}/chat`, {
      autoConnect: false,
      timeout: CONNECT_TIMEOUT_MS,
      auth: callback => callback({ token: getAccessToken() }),
    })
    let active = true
    const offline = () => { if (active) setConnection('offline') }
    const initialTimeout = window.setTimeout(offline, CONNECT_TIMEOUT_MS)
    const incoming = (event: { conversationId: number }) => {
      if (active && event.conversationId === conversationId) catchUp()
    }
    socket.on('connect', () => {
      socket.timeout(CONNECT_TIMEOUT_MS).emit('join', { conversationId }, (error: Error | null, reply?: { ok?: boolean }) => {
        if (!active || !socket.connected) return
        if (error || !reply?.ok) {
          socket.disconnect()
          offline()
        } else {
          window.clearTimeout(initialTimeout)
          setConnection('online')
        }
        catchUp()
      })
    })
    socket.on('disconnect', offline)
    socket.on('connect_error', offline)
    socket.on('message', incoming)
    socket.on('read', incoming)
    if (getAccessToken()) socket.connect()

    // Network interruptions auto-reconnect. Namespace denial and server-forced
    // disconnects need an explicit connect using the token refreshed by REST.
    const reconnect = window.setInterval(() => {
      if (!socket.active && getAccessToken()) socket.connect()
    }, MANAGER_HISTORY_REFETCH_MS)
    return () => {
      active = false
      window.clearTimeout(initialTimeout)
      window.clearInterval(reconnect)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [conversationId])

  return connection
}
