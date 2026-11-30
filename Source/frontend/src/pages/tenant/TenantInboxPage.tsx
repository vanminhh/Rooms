import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { listNotificationsPage, readAllNotifications, readNotification, type MyNotification } from '../../features/notifications/api'
import { useI18n } from '../../shared/i18n'
import '../../features/notifications/notifications.css'
import './tenant-activity.css'

export function TenantInboxPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const scope = authScopeKey(user)
  const query = useQuery({ queryKey: ['notifications', 'me', scope, page], queryFn: () => listNotificationsPage(page) })
  const mark = useMutation({
    mutationFn: async (item: MyNotification | null) => {
      if (!item) await readAllNotifications()
      else if (!item.readAt) await readNotification(item.id)
    },
    onSuccess: async (_, item) => {
      await client.invalidateQueries({ queryKey: ['notifications', 'me', scope] })
      if (item?.link?.startsWith('/thue/')) void navigate(item.link)
    },
  })
  return <div className="tenant-page tenant-inbox">
    <header className="tenant-page-head">
      <div className="tenant-activity-title"><h1>{t('nav.announcements')}</h1>
        {query.data && <span aria-live="polite"><StatusBadge tone={query.data.unreadCount ? 'reserved' : 'maintenance'}>{t('inbox.unread', { count: query.data.unreadCount })}</StatusBadge></span>}
      </div>
      {!!query.data?.unreadCount && <RoomsButton variant="outline" disabled={mark.isPending} onClick={() => mark.mutate(null)}>{t('inbox.markAll')}</RoomsButton>}
    </header>
    {query.isPending && <Spinner block label={t('inbox.loading')} />}
    {query.isError && <div className="tenant-panel tenant-activity-error"><FormError>{query.error.message}</FormError><RoomsButton variant="outline" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
    {mark.isError && <FormError>{mark.error.message}</FormError>}
    {query.data && <ElevatedCard className="tenant-panel">
      {!query.data.data.length ? <div className="tenant-empty"><strong>{t('inbox.empty')}</strong><p>{t('inbox.emptyHint')}</p></div> :
      <ul className="tenant-activity-list">{query.data.data.map(item => <li key={item.id}>
        <button className={'notifications-item' + (item.readAt ? ' notifications-item--read' : '')} type="button" disabled={mark.isPending} onClick={() => mark.mutate(item)}>
          <span className="tenant-notice-copy"><strong className="notifications-title">{item.title}</strong>
            {item.body && <span className="notifications-body">{item.body}</span>}
          </span>
          <span className="tenant-notice-meta">{!item.readAt && <StatusBadge>{t('inbox.new')}</StatusBadge>}
          <time className="notifications-time" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}</time>
          </span>
        </button></li>)}</ul>}
      {query.data.meta.total > query.data.meta.limit && <nav className="tenant-activity-pager" aria-label={t('nav.announcements')}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('viewing.previousPage')}</RoomsButton>
        <span>{t('viewing.page', { page })}</span>
        <RoomsButton variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{t('viewing.nextPage')}</RoomsButton>
      </nav>}
    </ElevatedCard>}
  </div>
}
