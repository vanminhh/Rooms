import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { usePublicContact } from '../features/auth/usePublicContact'
import { SocialLinks } from '../features/auth/SocialLinks'
import { ChatWidget } from '../features/public/ChatWidget'
import { roomIdOfPath } from '../features/public/chat'
import { I18nProvider } from '../shared/i18n'
import { useAuth } from './auth-context'
import { ChatHostContext } from './chat-host'

export function AppChatLayout() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const contact = usePublicContact()
  const [dialogHost, setDialogHost] = useState<HTMLDivElement | null>(null)
  const staff = user?.role === 'BOSS' || user?.role === 'MANAGER'
  const channels = <SocialLinks contact={contact.data} floating />
  return <ChatHostContext.Provider value={setDialogHost}>
    <Outlet />
    <div className="rooms-theme app-chat">
      {/* CHAT-20: Boss and managers get the staff assistant, Vietnamese only like the staff app (LOC-01). CHAT-30: tenants get the tenant assistant (vi/en). */}
      {staff
        ? <I18nProvider locale="vi"><ChatWidget channels={channels} host={dialogHost} key={user.id} mode="staff" page={pathname} /></I18nProvider>
        : <ChatWidget channels={channels} host={dialogHost} key={user?.id ?? 'visitor'} mode={user?.role === 'TENANT' ? 'tenant' : 'public'} roomId={roomIdOfPath(pathname)} fallbackPhone={contact.data?.phone} page={pathname} />}
    </div>
  </ChatHostContext.Provider>
}
