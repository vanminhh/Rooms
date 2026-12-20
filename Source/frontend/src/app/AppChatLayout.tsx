import { useLayoutEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { usePublicContact } from '../features/auth/usePublicContact'
import { ChatWidget } from '../features/public/ChatWidget'
import type { ManagerChatEntry } from '../features/public/ManagerChatPanel'
import { roomIdOfPath } from '../features/public/chat'
import { I18nProvider } from '../shared/i18n'
import { useAuth } from './auth-context'
import { ChatHostContext } from './chat-host'
import { CHAT_SCROLLERS, readPosition, restorePosition } from './chat-scroll'
import type { ReadingPosition } from './chat-scroll'

export function AppChatLayout() {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  const { user, status } = useAuth()
  const contact = usePublicContact()
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const floating = useRef<HTMLDivElement>(null)
  // A stable portal keeps the manager composer, pending uploads and handoff mounted
  // when moving between the launcher, the entry dialog and the chat page.
  const [surface] = useState(() => {
    const element = document.createElement('div')
    element.setAttribute('data-chat-surface', '')
    return element
  })
  // What each message list was showing just before the surface moves (expand and shrink).
  const reading = useRef(new Map<HTMLElement, ReadingPosition>())
  function rememberReading() {
    reading.current = new Map([...surface.querySelectorAll<HTMLElement>(CHAT_SCROLLERS)].map(box => [box, readPosition(box)]))
  }
  useLayoutEffect(() => {
    const target = host ?? floating.current
    target?.appendChild(surface)
    const remembered = reading.current
    const restore = () => { for (const box of surface.querySelectorAll<HTMLElement>(CHAT_SCROLLERS)) restorePosition(box, remembered.get(box)) }
    restore()
    reading.current = new Map()
    // The page header and fonts settle after the move and change the box height again: keep the position for a moment.
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(restore)
    for (const box of surface.querySelectorAll(CHAT_SCROLLERS)) observer?.observe(box)
    const stop = window.setTimeout(() => observer?.disconnect(), 1000)
    const interrupt = () => observer?.disconnect()
    surface.addEventListener('wheel', interrupt, { once: true, passive: true })
    surface.addEventListener('touchmove', interrupt, { once: true, passive: true })
    return () => { window.clearTimeout(stop); observer?.disconnect(); surface.removeEventListener('wheel', interrupt); surface.removeEventListener('touchmove', interrupt); if (target && surface.parentNode === target) target.removeChild(surface) }
  }, [host, surface])
  const fullPage = pathname.replace(/\/$/, '') === '/tro-chuyen'
  const staff = user?.role === 'BOSS' || user?.role === 'MANAGER'
  const tenantId = user?.role === 'TENANT' && !user.mustChangePassword ? user.id : undefined
  // CHAT-50: any signed-in customer account can message the manager (Boss until they rent).
  const chatAccountId = (user?.role === 'TENANT' || user?.role === 'GUEST') && !user.mustChangePassword ? user.id : undefined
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
  const sourcePage = fullPage && typeof state?.chatSource === 'string' ? state.chatSource : pathname
  function showPage(manager: boolean, id?: number) {
    rememberReading()
    const query = manager ? '?kenh=quan-ly' + (id ? '&c=' + id : '') : ''
    void navigate('/tro-chuyen' + query, {
      replace: fullPage, state: fullPage ? state : { chatSource: pathname, fromWidget: true },
    })
  }
  function leavePage() {
    rememberReading()
    if (state?.fromWidget) void navigate(-1)
    else void navigate(staff ? '/ql' : tenantId ? '/thue' : '/timphong', { replace: true })
  }
  const id = Number(params.get('c'))
  const display = { host: surface, fullPage, inDialog: Boolean(host && !fullPage),
    signedOut: !user && status !== 'loading',
    pageManager: fullPage && params.get('kenh') === 'quan-ly',
    pageConversationId: Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : undefined,
    showPage, leavePage, page: sourcePage, fallbackPhone: contact.data?.phone }
  return <ChatHostContext.Provider value={setHost}>
    <Outlet />
    <div ref={floating} className="rooms-theme app-chat">
      {/* CHAT-20: Boss and managers get the staff assistant, Vietnamese only like the staff app (LOC-01). CHAT-30: tenants get the tenant assistant (vi/en). */}
      {staff
        ? <I18nProvider locale="vi"><ChatWidget {...display} key={user.id} mode="staff" /></I18nProvider>
        : <ChatWidget {...display} key={`${user?.id ?? 'visitor'}:${user?.mustChangePassword ? 'locked' : 'ready'}`} mode={user?.role === 'TENANT' ? 'tenant' : 'public'} roomId={roomIdOfPath(sourcePage)}
          tenantId={tenantId} chatAccountId={chatAccountId} linkedEntry={linkedEntry} closeLinkedChat={closeLinkedChat} />}
    </div>
  </ChatHostContext.Provider>
}
