import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog, ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useAuth } from '../../app/auth-context'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { cancelOwnViewing, getOwnViewing, invalidateViewings } from '../../features/viewings/api'
import { viewingTime } from '../../features/viewings/time'
import { ViewingIcon } from '../../features/viewings/ViewingIcon'
import { useViewingStarted } from '../../features/viewings/useViewingStarted'
import { publicBuildingAddress } from '../../features/public/usePublicBuildings'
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
      <div>
        <div><p className="rooms-eyebrow">{t('viewing.detailTitle')}</p>
          <h1>{t('viewing.room', { code: v.roomCode })}</h1></div>
        <p>{t('viewing.code')}: <strong>#{v.id}</strong></p>
      </div>
    </header>
    <div className="tenant-grid own-viewing-detail">
      <ElevatedCard className="viewings-card tenant-panel own-viewings-card">
        <div className="tenant-panel-head viewings-card-head">
          <h2><span className="own-viewing-tile"><ViewingIcon name="building" /></span>{v.buildingName}</h2>
          <StatusBadge tone={open ? 'reserved' : 'maintenance'}>{t(`viewing.status.${v.status}`)}</StatusBadge>
        </div>
        <section><h3>{t('viewing.address')}</h3>
          <p className="own-viewing-line"><ViewingIcon name="pin" /><span>{publicBuildingAddress({ address: v.buildingAddress, ward: v.buildingWard, district: v.buildingDistrict })}</span></p></section>
        <section><h3>{t('viewing.day')}</h3>
          <div className="own-viewing-slot"><span className="own-viewing-tile"><ViewingIcon name="calendar" /></span>
            <div><strong>{viewingTime(v, lang)}</strong>{v.status === 'NEW' && !started && <span>{t('viewing.awaiting')}</span>}</div></div></section>
        {v.note && <section><h3>{t('viewing.noteLabel')}</h3><p>{v.note}</p></section>}
        {open && !started && <p className="own-viewing-line own-viewing-reminder"><ViewingIcon name="info" /><span>{t('viewing.onTime')}</span></p>}
      </ElevatedCard>
      <ElevatedCard className="viewings-card tenant-panel own-viewing-contact">
        <h2>{t('nav.contact')}</h2>
        <ViewingContacts contact={v.contact} bossContact={v.bossContact} />
        {open && <p>{t('viewing.reschedule')}</p>}
        {open && !started && <RoomsButton variant="outline" disabled={cancel.isPending} onClick={() => { cancel.reset(); setConfirm(true) }}><ViewingIcon name="cancel" />{t('viewing.cancel')}</RoomsButton>}
        {!confirm && cancel.isError && <FormError>{cancel.error.message}</FormError>}
      </ElevatedCard>
    </div>
    <ConfirmDialog open={confirm} title={t('viewing.cancelTitle')} description={<><p>{t('viewing.cancelDescription')}</p><FormError>{cancel.error?.message}</FormError></>}
      confirmLabel={t('viewing.cancel')} cancelLabel={t('viewing.keep')} pendingLabel={t('common.loading')} pending={cancel.isPending}
      onConfirm={() => void cancelOnce()} onClose={() => { if (!cancel.isPending) setConfirm(false) }} />
  </div>
}
