import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FormError, RoomsButton, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { useBuildingSelection } from '../buildings/building-selection'
import { buildingIdQuery } from '../buildings/api'
import { listServiceInquiries, updateServiceInquiry, type ServiceInquiryRow, type ServiceInquiryStatus } from './service-inquiries-api'

export function ServiceInquiriesPanel() {
  const { selectedBuildingId } = useBuildingSelection()
  const { user } = useAuth()
  const buildingId = buildingIdQuery(selectedBuildingId)
  // Changing building remounts the filter/page controls to avoid landing on an empty later page.
  return <ServiceInquiryList key={`${authScopeKey(user)}:${buildingId}`} buildingId={buildingId} />
}

function ServiceInquiryList({ buildingId }: { buildingId?: number }) {
  const { t, lang } = useI18n()
  const { user } = useAuth()
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<ServiceInquiryStatus | ''>('')
  const query = useQuery({
    queryKey: ['service-inquiries', authScopeKey(user), buildingId, status, page],
    queryFn: () => listServiceInquiries({ buildingId, status: status || undefined, page }),
    refetchInterval: 30_000,
  })
  const mutation = useMutation({
    mutationFn: (row: ServiceInquiryRow) => updateServiceInquiry(row.id, row.status, row.status === 'NEW' ? 'CONTACTED' : 'DONE'),
    onSuccess: () => client.invalidateQueries({ queryKey: ['service-inquiries', authScopeKey(user)] }),
    onError: () => { void query.refetch() },
  })
  return <section className="service-inquiries-panel" aria-label={t('services.inquiry.tab')}>
    <label className="rooms-field"><span className="rooms-field-label">{t('services.inquiry.status')}</span>
      <select className="rooms-field-input" value={status} onChange={event => { setStatus(event.target.value as ServiceInquiryStatus | ''); setPage(1); mutation.reset() }}>
        <option value="">{t('services.inquiry.all')}</option>
        {(['NEW', 'CONTACTED', 'DONE'] as const).map(value => <option key={value} value={value}>{t(`services.inquiry.${value}`)}</option>)}
      </select>
    </label>
    {query.isPending && <Spinner block label={t('services.inquiry.loading')} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('services.inquiry.retry')}</RoomsButton></>}
    <FormError>{mutation.error?.message}</FormError>
    {query.data && <>
      {query.data.data.length === 0 && <p className="service-inquiries-empty">{t('services.inquiry.empty')}</p>}
      <div className="service-inquiries-grid">{query.data.data.map(row => <article key={row.id} className="service-inquiry-card">
        <header><p>DV{row.id} · {row.building.name} ({row.building.code}) · {lang === 'en' ? 'Room' : 'Phòng'} {row.roomLabel}</p><span className={`service-inquiry-status service-inquiry-status--${row.status.toLowerCase()}`}>{t(`services.inquiry.${row.status}`)}</span></header>
        <h3>{t(`services.${row.serviceKey}.title`)}</h3>
        <p><strong>{row.customerName}</strong> · <a href={`tel:${row.phone}`}>{row.phone}</a></p>
        <p className="service-inquiry-note">{row.note}</p>
        <time dateTime={row.createdAt}>{new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(row.createdAt))}</time>
        <footer><a className="rooms-button rooms-button--outline" href={`tel:${row.phone}`}>{t('services.inquiry.call')}</a>
          {row.status !== 'DONE' && <RoomsButton disabled={mutation.isPending} onClick={() => mutation.mutate(row)}>{t(row.status === 'NEW' ? 'services.inquiry.CONTACTED' : 'services.inquiry.DONE')}</RoomsButton>}
        </footer>
      </article>)}</div>
      <nav aria-label={t('services.inquiry.tab')}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => { setPage(page - 1); mutation.reset() }}>{t('services.inquiry.previous')}</RoomsButton>
        <span>{t('services.inquiry.page', { page, total: query.data.meta.total })}</span>
        <RoomsButton variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => { setPage(page + 1); mutation.reset() }}>{t('services.inquiry.next')}</RoomsButton>
      </nav>
    </>}
  </section>
}
