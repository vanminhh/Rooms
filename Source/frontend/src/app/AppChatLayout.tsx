import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { usePublicContact } from '../features/auth/usePublicContact'
import { ChatWidget } from '../features/public/ChatWidget'
import { roomIdOfPath } from '../features/public/chat'
import { useAuth } from './auth-context'
import { ChatHostContext } from './chat-host'

export function AppChatLayout() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const contact = usePublicContact()
  const [dialogHost, setDialogHost] = useState<HTMLDivElement | null>(null)
  return <ChatHostContext.Provider value={setDialogHost}>
    <Outlet />
    <div className="rooms-theme app-chat">
      <ChatWidget host={dialogHost} key={user?.id ?? 'visitor'} roomId={roomIdOfPath(pathname)} fallbackPhone={contact.data?.phone} />
    </div>
  </ChatHostContext.Provider>
}
