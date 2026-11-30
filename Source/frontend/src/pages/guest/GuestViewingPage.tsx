import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog, ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useAuth } from '../../app/auth-context'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { cancelOwnViewing, getOwnViewing, invalidateViewings } from '../../features/viewings/api'
import { viewingTime } from '../../features/viewings/time'
import { useViewingStarted } from '../../features/viewings/useViewingStarted'
import { ViewingContacts } from '../../features/viewings/ViewingContacts'
import '../../features/viewings/viewings.css'
import '../tenant/tenant-profile-viewings.css'

export function GuestViewingPage() {
  const { id } = useParams(), { user } = useAuth()
  return <ViewingDetail key={`${user?.id}:${id}`} id={Number(id)} userId={user?.id} />
}
function ViewingDetail({ id, userId }: { id: number; userId?: number }) {
  const { t, lang } = useI18n(), client = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const sending = useRef(false)
  const validId = Number.isSafeInteger(id) && id > 0
  const query = useQuery({ queryKey: ['own-viewings', userId, 'detail', id], queryFn: () => getOwnViewing(id), enabled: validId && !!userId })
  const started = useViewingStarted(query.data)
  const cancel = useMutation({ mutationFn: () => cancelOwnViewing(id), onSuccess: async data => {
    client.setQueryData(['own-viewings', userId, 'detail', id], data)
    setConfirm(false)
    await invalidateViewings(client)
  }, onError: () => { void invalidateViewings(client) } })
  async function cancelOnce() {
    if (sending.current) return
    sending.current = true
    try { await cancel.mutateAsync() } catch { /* The mutation error is rendered below. */ } finally { sending.current = false }
  }
  if (!validId || (query.error instanceof ApiError && query.error.status === 404)) return <ElevatedCard className="viewings-state tenant-empty"><p>{t('viewing.notFound')}</p><Link className="tenant-link" to="/toi">{t('viewing.back')}</Link></ElevatedCard>
  if (query.isPending) return <Spinner block label={t('common.loading')} />
  if (query.isError) return <ElevatedCard className="viewings-state tenant-panel"><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('common.retry')}</RoomsButton></ElevatedCard>
  const v = query.data, open = v.status === 'NEW' || v.status === 'CONFIRMED'
  return <div className="viewings-days tenant-page own-viewings">
    <header className="tenant-page-head own-viewing-heading">
      <Link className="tenant-link" to="/toi"><span aria-hidden="true">← </span>{t('viewing.back')}</Link>
      <h1>{t('viewing.room', { code: v.roomCode })}</h1>
    </header>
    <div className="tenant-grid own-viewing-detail">
      <ElevatedCard className="viewings-card tenant-panel own-viewings-card">
        <div className="tenant-panel-head viewings-card-head">
          <h2>{v.buildingName}</h2>
          <StatusBadge tone={open ? 'reserved' : 'maintenance'}>{t(`viewing.status.${v.status}`)}</StatusBadge>
        </div>
        <p>{v.buildingAddress}</p>
        <div className="own-viewing-time"><span>{t('viewing.day')}</span><strong>{viewingTime(v, lang)}</strong></div>
        {v.note && <p>{v.note}</p>}
      </ElevatedCard>
      <ElevatedCard className="viewings-card tenant-panel own-viewing-contact">
        <h2>{t('nav.contact')}</h2>
        <ViewingContacts contact={v.contact} bossContact={v.bossContact} />
        {open && <p>{t('viewing.reschedule')}</p>}
        {open && !started && <RoomsButton variant="outline" disabled={cancel.isPending} onClick={() => { cancel.reset(); setConfirm(true) }}>{t('viewing.cancel')}</RoomsButton>}
        {!confirm && cancel.isError && <FormError>{cancel.error.message}</FormError>}
      </ElevatedCard>
    </div>
    <ConfirmDialog open={confirm} title={t('viewing.cancelTitle')} description={<><p>{t('viewing.cancelDescription')}</p><FormError>{cancel.error?.message}</FormError></>}
      confirmLabel={t('viewing.cancel')} cancelLabel={t('viewing.keep')} pendingLabel={t('common.loading')} pending={cancel.isPending}
      onConfirm={() => void cancelOnce()} onClose={() => { if (!cancel.isPending) setConfirm(false) }} />
  </div>
}
