import { useStaffText } from '../../shared/i18n/staff'
import { useI18n } from '../../shared/i18n'
import { ServiceInquiriesPanel } from '../../features/requests/ServiceInquiriesPanel'
import { PublicInquiriesPanel } from '../../features/requests/PublicInquiriesPanel'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { buildingIdQuery } from '../../features/buildings/api'
import { SelectField } from '../../features/buildings/fields'
import { listRequests, requestStatuses, requestTypes, type RequestStatus } from '../../features/requests/api'
import { RequestCard } from '../../features/requests/RequestCard'
import './requests.css'

const columns: { title: string; statuses: RequestStatus[] }[] = [
  { title: 'Chờ xử lý', statuses: ['PENDING'] },
  { title: 'Đang xử lý', statuses: ['IN_PROGRESS', 'ESCALATED'] },
  { title: 'Hoàn thành', statuses: ['APPROVED', 'RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] },
]
export function RequestsPage() {
  const { t } = useI18n()
  const tr = useStaffText()
  const { user } = useAuth()
  const { selectedBuildingId } = useBuildingSelection()
  const buildingId = buildingIdQuery(selectedBuildingId)
  const [params, setParams] = useSearchParams()
  const publicGroup = params.get('tab') === 'public'
  const serviceGroup = !publicGroup && params.get('group') === 'services'
  const pending = params.get('status') === 'PENDING'
  const groupTabs = <div className="request-group-tabs" role="group" aria-label={tr('Loại yêu cầu')}>
    <RoomsButton variant={serviceGroup || publicGroup ? 'outline' : 'primary'} aria-pressed={!serviceGroup && !publicGroup} onClick={() => setParams(pending ? { status: 'PENDING' } : {})}>{t('services.inquiry.otherTab')}</RoomsButton>
    <RoomsButton variant={publicGroup ? 'primary' : 'outline'} aria-pressed={publicGroup} onClick={() => setParams(pending ? { tab: 'public', status: 'PENDING', mine: 'true' } : { tab: 'public' })}>{tr('Yêu cầu của khách')}</RoomsButton>
    <RoomsButton variant={serviceGroup ? 'primary' : 'outline'} aria-pressed={serviceGroup} onClick={() => setParams({ group: 'services' })}>{t('services.inquiry.tab')}</RoomsButton>
  </div>
  const type = params.get('type') ?? ''
  const status = params.get('status') ?? ''
  const requestedPage = Number(params.get('page'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const focus = Number(params.get('requestId'))
  const query = useQuery({
    enabled: !serviceGroup && !publicGroup,
    queryKey: ['requests', authScopeKey(user), buildingId, type, status, page, focus],
    queryFn: async ({ signal }) => {
      const filters = { buildingId, type: Object.hasOwn(requestTypes, type) ? type : undefined, status: Object.hasOwn(requestStatuses, status) ? status : undefined }
      let result = await listRequests({ ...filters, page })
      // Dashboard links can target an older approved renewal. The staff API exposes only a paginated list.
      while (focus > 0 && !signal.aborted && !result.data.some(row => row.id === focus) && result.meta.page * result.meta.limit < result.meta.total) {
        result = await listRequests({ ...filters, page: result.meta.page + 1 })
      }
      return result
    },
  })
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('requestId')
    next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  const data = query.data
  const heading = <SectionHeading description={tr('Theo dõi yêu cầu của khách, cư dân và dịch vụ tại nhà.')}>{tr("Yêu cầu")}</SectionHeading>
  if (publicGroup) return <div className="requests-page">{heading}{groupTabs}<PublicInquiriesPanel key={`${authScopeKey(user)}:${buildingId}`} buildingId={buildingId} /></div>
  if (serviceGroup) return <div className="requests-page">{heading}{groupTabs}<ServiceInquiriesPanel /></div>
  return <div className="requests-page">{heading}
    {groupTabs}
    <div className="requests-filters staff-picker tenant-filters">
      <SelectField label={tr("Loại yêu cầu")} value={type} onChange={e => change('type', e.target.value)}>
        <option value="">{tr("Tất cả loại")}</option>
        {Object.entries(requestTypes).map(([key, label]) => <option key={key} value={key}>{tr(label)}</option>)}
      </SelectField>
      <SelectField label={tr("Trạng thái")} value={status} onChange={e => change('status', e.target.value)}>
        <option value="">{tr("Tất cả trạng thái")}</option>
        {Object.entries(requestStatuses).map(([key, label]) => <option key={key} value={key}>{tr(label)}</option>)}
      </SelectField>
    </div>
    {query.isPending && <Spinner block label={tr("Đang tải yêu cầu")} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></>}
    {data && <>{focus > 0 && !data.data.some(row => row.id === focus) && <p>{tr("Yêu cầu đã đổi trạng thái hoặc nằm ngoài bộ lọc hiện tại.")}</p>}
      <div className="requests-board">{columns.map(column => {
        const rows = data.data.filter(row => column.statuses.includes(row.status))
        return <section key={column.title}><header><h3>{tr(column.title)}</h3>
          <span className="request-column-count" title={tr('Số yêu cầu trên trang này')}>{rows.length}</span></header>
          {rows.length ? rows.map(row => <RequestCard key={`${user?.id}:${row.id}:${row.status}`} row={row} boss={user?.role === 'BOSS'} expanded={row.id === focus} />) : <p>{tr("Chưa có yêu cầu trên trang này.")}</p>}
        </section>
      })}</div>
      <nav aria-label={tr("Phân trang yêu cầu")}><RoomsButton disabled={data.meta.page <= 1} onClick={() => change('page', String(data.meta.page - 1))}>{tr("Trang trước")}</RoomsButton>
        <span>{tr("Trang")} {data.meta.page} · {data.meta.total} {tr("yêu cầu")}</span>
        <RoomsButton disabled={data.meta.page * data.meta.limit >= data.meta.total} onClick={() => change('page', String(data.meta.page + 1))}>{tr("Trang sau")}</RoomsButton></nav>
    </>}
  </div>
}
