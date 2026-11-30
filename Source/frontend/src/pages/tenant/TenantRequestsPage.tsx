import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useI18n } from '../../shared/i18n'
import { formatMoney, formatDate } from '../../shared/formatters'
import type { StatusTone } from '../../shared/status-labels'
import { SelectField, TextAreaField } from '../../features/buildings/fields'
import { listMyContracts } from '../../features/contracts/api'
import { allPages } from '../../features/contracts/forms'
import { requestTypes } from '../../features/requests/api'
import { changeRequest, saveReview, useMyRequests, type TenantRequest } from '../../features/requests/tenant-api'
import { TenantRequestForm } from '../../features/requests/TenantRequestForm'
import './tenant-activity.css'

const hanoiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
const tones: Record<TenantRequest['status'], StatusTone> = {
  PENDING: 'reserved', IN_PROGRESS: 'occupied', ESCALATED: 'reserved', RESOLVED: 'available',
  CLOSED: 'maintenance', APPROVED: 'available', REJECTED: 'maintenance', CANCELLED: 'maintenance',
}

function IncidentReview({ row, refresh }: { row: TenantRequest; refresh: () => Promise<void> }) {
  const { t } = useI18n()
  const [rating, setRating] = useState(row.reviewRating ?? 5)
  const [comment, setComment] = useState(row.reviewComment ?? '')
  const save = useMutation({ mutationFn: () => saveReview(row, rating, comment), onSuccess: refresh })
  const editable = !row.reviewAt || Date.parse(hanoiDate.format(new Date())) - Date.parse(hanoiDate.format(new Date(row.reviewAt))) < 7 * 86400000
  return <section className="tenant-request-review"><h3>{t('req.review')}</h3>
    {row.reviewHiddenAt && <p>{t('req.hidden')}</p>}
    {editable ? <form onSubmit={e => { e.preventDefault(); save.mutate() }}>
      <SelectField label={t('req.rating')} value={rating} onChange={e => setRating(Number(e.target.value))}>{[1,2,3,4,5].map(v => <option key={v} value={v}>{v} ★</option>)}</SelectField>
      {!row.reviewHiddenAt && <TextAreaField label={t('req.comment')} value={comment} onChange={e => setComment(e.target.value)} />}
      <RoomsButton type="submit" disabled={save.isPending}>{t('req.save')}</RoomsButton>
    </form> : <p>{row.reviewRating} ★ {row.reviewComment}</p>}
    {save.isError && <FormError>{save.error.message}</FormError>}
  </section>
}

function Details({ row }: { row: TenantRequest }) {
  const { t } = useI18n()
  const { key } = useMyRequests()
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: key })
  const action = useMutation({ mutationFn: (name: 'cancel' | 'confirm' | 'reopen') => changeRequest(row.id, name), onSuccess: refresh })
  const history: [TenantRequest['status'], string | null][] = [['PENDING', row.createdAt], ['ESCALATED', row.escalatedAt], ['RESOLVED', row.resolvedAt], ['CLOSED', row.closedAt]]
  return <div className="tenant-request-detail">
    <article className="tenant-panel tenant-request-summary">
      <div className="tenant-panel-head"><div><p className="tenant-activity-meta">{t(`req.${row.type}`)} · #{row.id}</p><h2>{row.title}</h2></div>
        <StatusBadge tone={tones[row.status]}>{t(`req.${row.status}`)}</StatusBadge></div>
      {row.description && <p className="tenant-request-description">{row.description}</p>}
      {row.decisionNote && <div className="tenant-request-response"><h3>{t('req.decision')}</h3><p>{row.decisionNote}</p></div>}
      {row.type === 'RENEW' && row.payload.contractId && <Link className="tenant-link" to={'/thue/hop-dong/' + row.payload.contractId}>{t('contracts.details')}</Link>}
      {!!row.photos?.length && <div className="tenant-request-photos">{row.photos.map(photo => <img key={photo.publicId} src={photo.url} alt={t('req.photos')} loading="lazy" width="120" />)}</div>}
      {row.cost != null && <p>{t('req.cost')}: <strong>{formatMoney(row.cost)}</strong></p>}
      {row.payload?.plannedMoveOutDate && <p>{t('req.end')}: {formatDate(row.payload.plannedMoveOutDate)}</p>}
      {row.payload?.endDate && <p>{t('req.early', { date: formatDate(row.payload.endDate) })}</p>}
      {row.payload?.remainingRent != null && <p>{t('req.remaining')}: {formatMoney(row.payload.remainingRent)}</p>}
      {row.status === 'PENDING' && <RoomsButton variant="outline" disabled={action.isPending} onClick={() => action.mutate('cancel')}>{t('req.cancel')}</RoomsButton>}
      {row.type === 'INCIDENT' && row.status === 'RESOLVED' && <div className="contracts-actions">
        <RoomsButton disabled={action.isPending} onClick={() => action.mutate('confirm')}>{t('req.confirm')}</RoomsButton>
        <RoomsButton variant="outline" disabled={action.isPending} onClick={() => action.mutate('reopen')}>{t('req.reopen')}</RoomsButton></div>}
      {action.isError && <FormError>{action.error.message}</FormError>}
      {row.type === 'INCIDENT' && row.status === 'CLOSED' && <IncidentReview key={row.reviewUpdatedAt ?? row.reviewAt ?? row.id} row={row} refresh={refresh} />}
    </article>
    <section className="tenant-panel"><h2>{t('req.timeline')}</h2>
      <ol className="tenant-request-timeline">{history.filter(([, date]) => date).map(([status, date]) => <li key={status}>
        <strong>{t(`req.${status}`)}</strong><time dateTime={date!}>{formatDate(hanoiDate.format(new Date(date!)))}</time></li>)}
        {!history.some(([status, date]) => status === row.status && date) && <li><strong>{t(`req.${row.status}`)}</strong></li>}</ol>
    </section>
  </div>
}

function NewIncident() {
  const { t } = useI18n()
  const { user } = useAuth()
  const [selected, setSelected] = useState(0)
  const contracts = useQuery({ queryKey: ['my-contracts', 'overview', authScopeKey(user)], queryFn: () => allPages(page => listMyContracts(page, 100)) })
  const active = contracts.data?.filter(c => c.status === 'ACTIVE') ?? []
  const id = active.find(c => c.id === selected)?.id ?? active[0]?.id
  return <section id="tenant-new-incident" className="tenant-panel tenant-new-incident" aria-label={t('req.INCIDENT')}>{contracts.isPending && <Spinner label={t('contracts.loading')} />}
    {contracts.isError && <><FormError>{contracts.error.message}</FormError><RoomsButton onClick={() => void contracts.refetch()}>{t('contracts.retry')}</RoomsButton></>}
    {contracts.isSuccess && !id && <p className="tenant-empty">{t('req.noneActive')}</p>}
    {id && <><SelectField label={t('contracts.chooseRoom')} value={id} onChange={e => setSelected(Number(e.target.value))}>{active.map(c => <option key={c.id} value={c.id}>{c.building.name} · {c.room.code}</option>)}</SelectField>
      <TenantRequestForm key={id} type="INCIDENT" contractId={id} /></>}
  </section>
}
export function TenantRequestsPage() {
  const { t } = useI18n()
  const { id } = useParams()
  const { query } = useMyRequests()
  const [filter, setFilter] = useState('')
  const [create, setCreate] = useState(false)
  const rows = query.data?.filter(row => !filter || row.type === filter) ?? []
  const detail = query.data?.find(row => row.id === Number(id))
  return <div className="tenant-page tenant-requests"><header className="tenant-page-head"><h1>{t(id ? 'nav.requestDetail' : 'nav.requests')}</h1>
    {id ? <Link className="tenant-link" to="/thue/yeu-cau">{t('req.history')}</Link> : query.isSuccess && <RoomsButton variant={create ? 'outline' : 'primary'}
      aria-expanded={create} aria-controls={create ? 'tenant-new-incident' : undefined} onClick={() => setCreate(!create)}>{t(create ? 'nav.close' : 'req.INCIDENT')}</RoomsButton>}
    </header>
    {query.isPending && <Spinner block label={t('common.loading')} />}
    {query.isError && <div className="tenant-panel tenant-activity-error"><FormError>{query.error.message}</FormError><RoomsButton variant="outline" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
    {query.isSuccess && (id ? detail ? <Details key={id} row={detail} /> : <FormError>{t('req.missing')}</FormError> : <>
      {create && <NewIncident />}
      <ElevatedCard className="tenant-panel">
        <div className="tenant-panel-head"><h2>{t('req.history')}</h2>
          {!!query.data.length && <SelectField label={t('req.filterType')} value={filter} onChange={e => setFilter(e.target.value)}><option value="">{t('req.all')}</option>
            {(Object.keys(requestTypes) as TenantRequest['type'][]).map(type => <option key={type} value={type}>{t(`req.${type}`)}</option>)}</SelectField>}
        </div>
        {!rows.length ? <div className="tenant-empty"><strong>{t(filter ? 'req.empty' : 'req.emptyHistory')}</strong>
          {filter ? <RoomsButton variant="outline" onClick={() => setFilter('')}>{t('req.all')}</RoomsButton> :
            <><p>{t('req.emptyHint')}</p><Link className="tenant-link" to="/thue/hop-dong">{t('contracts.back')}</Link></>}
        </div> :
          <ul className="tenant-activity-list">{rows.map(row => <li key={row.id}><Link className="tenant-request-row" to={'/thue/yeu-cau/' + row.id}>
            <span><strong>{row.title}</strong><small>{t(`req.${row.type}`)} · <time dateTime={row.createdAt}>{formatDate(hanoiDate.format(new Date(row.createdAt)))}</time></small></span>
            <StatusBadge tone={tones[row.status]}>{t(`req.${row.status}`)}</StatusBadge>
          </Link></li>)}</ul>}
      </ElevatedCard>
    </>)}
  </div>
}
