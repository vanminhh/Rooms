import { useEffect, useId, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { listMyNotifications, readAllNotifications, readNotification, type MyNotification } from './api'
import './notifications.css'

// NOTI-11 (Q-P4-18, Q-P4-51): a red dot with the unread count; the popup lists the 10 newest, read ones dimmed but kept.
// In-app only: nothing here touches mail. Seen after login, no push.
// The kit header closes its mobile menu on any click in the action slot; the toggle stops that, an item click lets it close.
export function NotificationBell({ inboxHref }: { inboxHref?: string }) {
  const { t, lang } = useI18n()
  const { user } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const panelId = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const focusBell = () => wrap.current?.querySelector<HTMLButtonElement>('button')?.focus()
  const queryKey = ['notifications', 'me', authScopeKey(user)]
  const query = useQuery({ queryKey, queryFn: listMyNotifications, enabled: !!user, refetchInterval: 60_000 })
  const unread = query.data?.unreadCount ?? 0
  const badge = unread > 99 ? '99+' : String(unread)
  const label = t('nav.announcements')

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [open])

  const refresh = () => client.invalidateQueries({ queryKey })
  async function openItem(item: MyNotification) {
    setError('')
    try {
      if (!item.readAt) { await readNotification(item.id); await refresh() }
      if (item.link) { setOpen(false); void navigate(item.link) }
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('common.apiGeneric')) }
  }
  async function readAll(button: HTMLButtonElement) {
    setError('')
    try {
      await readAllNotifications()
      if (document.activeElement === button) focusBell()
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('common.apiGeneric')) }
  }

  return <div ref={wrap} className="notifications-bell" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      focusBell()
    }
  }}>
    <RoomsButton type="button" variant="outline" className="notifications-toggle" aria-expanded={open} aria-controls={open ? panelId : undefined}
      aria-label={unread ? `${label}, ${t('inbox.unread', { count: unread })}` : label}
      onClick={event => { event.stopPropagation(); setOpen(value => !value) }}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 8.5h17C20.5 16 18 15 18 9ZM10 20a2.3 2.3 0 0 0 4 0" />
      </svg>{unread > 0 && <span className="notifications-dot" aria-hidden="true">{badge}</span>}
    </RoomsButton>
    {open && <div id={panelId} className="notifications-popup" role="region" aria-label={label}>
      <ElevatedCard className="notifications-card">
        <div className="notifications-head"><strong>{label}</strong>
          {unread > 0 && <RoomsButton type="button" variant="outline" onClick={event => { event.stopPropagation(); void readAll(event.currentTarget) }}>{t('inbox.markAll')}</RoomsButton>}</div>
        {query.isPending && <Spinner label={t('inbox.loading')} />}
        {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></>}
        {error && <FormError>{error}</FormError>}
        {query.isSuccess && (query.data.items.length === 0 ? <p>{t('inbox.empty')}</p>
          : <ul className="notifications-list">{query.data.items.map(item => <li key={item.id}>
            <button type="button" className={`notifications-item${item.readAt ? ' notifications-item--read' : ''}`} onClick={() => void openItem(item)}>
              <span className="notifications-title">{item.title}</span>
              {item.body && <span className="notifications-body">{item.body}</span>}
              <time className="notifications-time" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', { timeZone: 'Asia/Ho_Chi_Minh' })}</time>
            </button></li>)}</ul>)}
        {inboxHref && <Link className="notifications-all" to={inboxHref} onClick={() => setOpen(false)}>{t('inbox.viewAll')}</Link>}
      </ElevatedCard>
    </div>}
  </div>
}
