import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { apiRequest } from '../../shared/api'
import { formatDate } from '../../shared/formatters'
import { listMyNotifications } from '../notifications/api'
import { LazyReportChart } from '../reports/LazyReportChart'
import { useMyRequests } from './tenant-api'

interface Period { periodNo: number; periodStart: string | null; electricKwh: number | null; waterM3: number | null }
export function TenantOperationsOverview({ scope, contractId }: { scope: string; contractId?: number }) {
  const { t } = useI18n()
  const { query: requests } = useMyRequests()
  const inbox = useQuery({ queryKey: ['notifications', 'me', scope], queryFn: listMyNotifications })
  const usage = useQuery({ queryKey: ['my-consumption', scope, contractId], enabled: !!contractId,
    queryFn: () => apiRequest<Period[]>('/me/consumption?contractId=' + contractId + '&periods=6') })
  const rows = usage.data?.map(p => ({ ...p, label: p.periodStart ? formatDate(p.periodStart) : String(p.periodNo) })) ?? []
  const openRequests = requests.data?.filter(r => ['PENDING', 'IN_PROGRESS', 'ESCALATED'].includes(r.status) || (r.type === 'INCIDENT' && r.status === 'RESOLVED')).length
  return <>
    <div className="tenant-activity-metrics">
      {inbox.data && <Link className="tenant-metric" to="/thue/thong-bao" aria-label={t('inbox.unread', { count: inbox.data.unreadCount })}>
        <span>{t('tenant.unread')}</span><strong>{inbox.data.unreadCount}</strong>
      </Link>}
      {openRequests !== undefined && <Link className="tenant-metric" to="/thue/yeu-cau" aria-label={t('req.open', { count: openRequests })}>
        <span>{t('tenant.openRequests')}</span><strong>{openRequests}</strong>
      </Link>}
      {[inbox, requests].map((q, i) => q.isError && <div key={i} className="tenant-panel"><FormError>{q.error.message}</FormError><RoomsButton variant="outline" onClick={() => void q.refetch()}>{t('contracts.retry')}</RoomsButton></div>)}
      {(inbox.isPending || requests.isPending) && <Spinner label={t('contracts.loading')} />}
    </div>
    {contractId !== undefined && <ElevatedCard className="tenant-panel tenant-usage">
      <h2>{t('tenant.usage')}</h2>
      {usage.isPending && <Spinner label={t('contracts.loading')} />}
      {usage.isError && <><FormError>{usage.error.message}</FormError><RoomsButton variant="outline" onClick={() => void usage.refetch()}>{t('contracts.retry')}</RoomsButton></>}
      {usage.isSuccess && !rows.length && <p className="tenant-usage-empty">{t('req.noPeriods')}</p>}
      {rows.length > 0 && <div className="tenant-grid">{(['electricKwh','waterM3'] as const).map(key => {
        const label = t(key === 'electricKwh' ? 'req.electric' : 'req.water')
        return <LazyReportChart key={key} kind="series" title={label} rows={rows} category="label" series={[{ key, label, kind: 'bar' }]} format={value => value.toLocaleString('vi-VN')} />
      })}</div>}
    </ElevatedCard>}
  </>
}
