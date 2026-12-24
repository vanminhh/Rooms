import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useAuth } from '../../app/auth-context'
import { useI18n } from '../../shared/i18n'
import { listOwnViewings } from '../../features/viewings/api'
import { isUpcoming, viewingTime } from '../../features/viewings/time'
import { ViewingIcon } from '../../features/viewings/ViewingIcon'
import '../../features/viewings/viewings.css'
import '../tenant/tenant-profile-viewings.css'

export function GuestHomePage() {
  const { user } = useAuth()
  return user ? <OwnViewings key={user.id} userId={user.id} guest={user.role === 'GUEST'} /> : null
}
function OwnViewings({ userId, guest }: { userId: number; guest: boolean }) {
  const { t, lang } = useI18n()
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['own-viewings', userId, 'list', page], queryFn: () => listOwnViewings(page) })
  return <div className="viewings-days tenant-page own-viewings">
    <header className="tenant-page-head own-viewings-head">
      <div>
        {guest && <p className="rooms-eyebrow">{t('guest.eyebrow')}</p>}
        <h1>{t('guest.title')}</h1>
        <p>{t('guest.intro')}</p>
      </div>
      <Link className="rooms-button rooms-button--primary" to="/phong"><span aria-hidden="true">+</span>{t('guest.book')}</Link>
    </header>
    {query.isPending ? <Spinner block label={t('common.loading')} /> : query.isError ? <ElevatedCard className="tenant-panel viewings-state">
      <FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('common.retry')}</RoomsButton>
    </ElevatedCard> : !query.data.data.length ? <ElevatedCard className="viewings-state tenant-empty">
      <p>{t('guest.empty')}</p>
      <Link className="rooms-button rooms-button--primary" to="/phong">{t('nav.findRoom')}</Link>
    </ElevatedCard>
      : <>{[true, false].map(upcoming => {
        const rows = query.data.data.filter(v => isUpcoming(v) === upcoming)
        return rows.length ? <section key={String(upcoming)} className={`own-viewings-group${upcoming ? '' : ' own-viewings-group--past'}`}>
          <div className="own-viewings-group-head"><h2>{t(upcoming ? 'viewing.upcoming' : 'viewing.history')}</h2>
            {/* One page only: with more pages this would count part of the list. */}
            {query.data.meta.total <= 20 && <span>{t('viewing.count', { count: rows.length })}</span>}</div>
          <div className="viewings-cards">{rows.map(v => <ElevatedCard key={v.id} className="viewings-card tenant-panel own-viewings-card">
            <div className="tenant-panel-head viewings-card-head">
              <h3><Link className="tenant-link" to={`/toi/lich-hen/${v.id}`}>{t('viewing.room', { code: v.roomCode })} · {v.buildingName}</Link></h3>
              <StatusBadge tone={isUpcoming(v) ? 'reserved' : 'maintenance'}>{t(`viewing.status.${v.status}`)}</StatusBadge>
            </div>
            <p className="own-viewing-line"><ViewingIcon name="pin" /><span>{v.buildingAddress}</span></p>
            <p className="own-viewing-line"><ViewingIcon name="clock" /><span>{t('viewing.day')}: <strong>{viewingTime(v, lang)}</strong></span></p>
            {upcoming && <div className="own-viewing-foot">
              {v.status === 'NEW' && <span>{t('viewing.awaiting')}</span>}
              {/* The room link covers the whole card; this only shows that it opens. */}
              <strong aria-hidden="true">{t('viewing.open')} →</strong>
            </div>}
          </ElevatedCard>)}</div></section> : null
      })}</>}
    {query.data && query.data.meta.total > 20 && <nav className="viewings-actions" aria-label={t('guest.title')}>
      <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('viewing.previousPage')}</RoomsButton>
      <span>{t('viewing.page', { page })}</span>
      <RoomsButton variant="outline" disabled={page * 20 >= query.data.meta.total} onClick={() => setPage(page + 1)}>{t('viewing.nextPage')}</RoomsButton>
    </nav>}
  </div>
}
