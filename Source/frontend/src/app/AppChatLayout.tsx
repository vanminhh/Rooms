import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { usePublicContact } from '../features/auth/usePublicContact'
import { ChatWidget } from '../features/public/ChatWidget'
import type { ManagerChatEntry } from '../features/public/ManagerChatPanel'
import { roomIdOfPath } from '../features/public/chat'
import { I18nProvider } from '../shared/i18n'
import { useAuth } from './auth-context'
import { ChatHostContext } from './chat-host'

export function AppChatLayout() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const contact = usePublicContact()
  const [dialogHost, setDialogHost] = useState<HTMLDivElement | null>(null)
  const staff = user?.role === 'BOSS' || user?.role === 'MANAGER'
  const tenantId = user?.role === 'TENANT' && !user.mustChangePassword ? user.id : undefined
  const params = new URLSearchParams(search)
  const chatLink = tenantId && pathname.replace(/\/$/, '') === '/thue' ? params.get('chat') : null
  let linkedEntry: ManagerChatEntry | undefined
  if (chatLink === 'manager') linkedEntry = { source: 'DIRECT', draft: '' }
  else if (chatLink && /^\d{1,10}$/.test(chatLink) && Number(chatLink) > 0 && Number(chatLink) <= 2_147_483_647) {
    linkedEntry = { conversationId: Number(chatLink) }
  }
  function closeLinkedChat() {
    params.delete('chat')
    void navigate({ pathname, search: params.toString(), hash }, { replace: true, preventScrollReset: true })
  }
  return <ChatHostContext.Provider value={setDialogHost}>
    <Outlet />
    <div className="rooms-theme app-chat">
      {/* CHAT-20: Boss and managers get the staff assistant, Vietnamese only like the staff app (LOC-01). CHAT-30: tenants get the tenant assistant (vi/en). */}
      {staff
        ? <I18nProvider locale="vi"><ChatWidget host={dialogHost} key={user.id} mode="staff" page={pathname} /></I18nProvider>
        : <ChatWidget host={dialogHost} key={`${user?.id ?? 'visitor'}:${user?.mustChangePassword ? 'locked' : 'ready'}`} mode={user?.role === 'TENANT' ? 'tenant' : 'public'} roomId={roomIdOfPath(pathname)} fallbackPhone={contact.data?.phone} page={pathname}
          tenantId={tenantId} linkedEntry={linkedEntry} closeLinkedChat={closeLinkedChat} />}
    </div>
  </ChatHostContext.Provider>
}
