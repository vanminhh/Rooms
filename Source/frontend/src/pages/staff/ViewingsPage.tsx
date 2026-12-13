import { useStaffText } from '../../shared/i18n/staff'
import { viewingDay } from '../../features/viewings/time'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { EditDialog, FormError, RoomsButton, SectionHeading, Spinner, TextField } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import type { BuildingSelection } from '../../features/buildings/building-selection'
import { SelectField } from '../../features/buildings/fields'
import { plusDays, todayHanoi } from '../../features/pricing/labels'
import { listViewings } from '../../features/viewings/api'
import type { ViewingView } from '../../features/viewings/api'
import { ViewingCard } from '../../features/viewings/ViewingCard'
import { ViewingForm } from '../../features/viewings/ViewingForm'
import { formatDate } from '../../shared/formatters'
import { viewingStatusLabels } from '../../shared/status-labels'
import type { ViewingStatus } from '../../shared/status-labels'
import '../../features/viewings/viewings.css'

const LIST_LIMIT = 100

// Group adjacent dates to preserve the booking order.
function groupByDate(rows: ViewingView[]): [string, ViewingView[]][] {
  const groups: [string, ViewingView[]][] = []
  for (const row of rows) {
    const date = viewingDay(row)
    const last = groups[groups.length - 1]
    if (last && last[0] === date) last[1].push(row)
    else groups.push([date, [row]])
  }
  return groups
}

function ViewingList({ selection, status, from, to }: { selection: BuildingSelection; status: ViewingStatus | ''; from: string; to: string }) {
  const tr = useStaffText()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['viewings', 'list', selection, status, from, to, page],
    queryFn: () => listViewings({
      buildingId: selection, status: status || undefined, from: from || undefined, to: to || undefined, page, limit: LIST_LIMIT,
    }),
  })

  if (query.isPending) return <Spinner block label={tr("Đang xử lý")} />
  if (query.isError) return <div className="viewings-state">
    <FormError>{query.error.message}</FormError>
    <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
  </div>
  const { data: viewings, meta } = query.data
  return <>
    {viewings.length === 0
      ? <p className="rooms-empty">{tr(from || to ? "Chưa có lịch hẹn nào trong khoảng ngày này" : "Không có lịch hẹn phù hợp.")}</p>
      : <div className="viewings-days">
        {groupByDate(viewings).map(([date, rows]) => <section key={rows[0].id} className="viewings-day" aria-label={formatDate(date)}>
          <header className="viewings-day-heading"><h3>{formatDate(date)}</h3>
            <small>{(rows.length === 1 ? tr('1 lịch hẹn') : tr('{count} lịch hẹn').replace('{count}', String(rows.length)))}{meta.total > meta.limit && <> · {tr('trên trang này')}</>}</small>
          </header>
          <div className="viewings-cards">{rows.map(viewing => <ViewingCard key={viewing.id} viewing={viewing} />)}</div>
        </section>)}
      </div>}
    {(page > 1 || meta.total > meta.limit) && <nav className="viewings-pagination" aria-label={tr("Phân trang lịch hẹn")}>
      <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
      <span>{tr("Trang")} {page}</span>
      <RoomsButton variant="outline" disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}

// Staff viewings (VIEW-03, VIEW-04, VIEW-09): by date range (default today to +30 days), by status, add by hand.
export function ViewingsPage() {
  const [params] = useSearchParams()
  if (params.has('id')) return <LinkedViewing value={params.get('id') ?? ''} />
  const newOnly = params.get('status') === 'NEW'
  return <ViewingsScreen key={newOnly ? 'new' : 'scheduled'} newOnly={newOnly} />
}

// TEAM-07: open the single viewing mentioned in the GROUP, within the caller's current scope.
function LinkedViewing({ value }: { value: string }) {
  const { user } = useAuth()
  const tr = useStaffText()
  const [, setParams] = useSearchParams()
  const id = Number(value)
  const valid = /^[1-9]\d*$/.test(value) && id <= 2_147_483_647
  const query = useQuery({
    queryKey: ['viewings', 'linked', authScopeKey(user), id], enabled: valid,
    queryFn: () => listViewings({ id, limit: 1 }), retry: false, gcTime: 0,
  })
  const viewing = query.data?.data[0]
  return <>
    <header className="tenant-section-head"><h2>{tr('Lịch hẹn')}</h2>
      <RoomsButton variant="outline" onClick={() => setParams({})}>{tr('Tất cả lịch hẹn')}</RoomsButton></header>
    {valid && query.isPending ? <Spinner block label={tr('Đang tải lịch hẹn')} />
      : query.isError ? <FormError>{query.error.message}</FormError>
      : viewing?.id === id ? <ViewingCard viewing={viewing} /> : <p className="rooms-empty">{tr('Không có lịch hẹn phù hợp.')}</p>}
  </>
}

function ViewingsScreen({ newOnly }: { newOnly: boolean }) {
  const tr = useStaffText()
  const { selectedBuildingId } = useBuildingSelection()
  const [from, setFrom] = useState(() => newOnly ? '' : todayHanoi())
  const [to, setTo] = useState(() => newOnly ? '' : plusDays(todayHanoi(), 30))
  const [status, setStatus] = useState<ViewingStatus | ''>(newOnly ? 'NEW' : '')
  const [allBuildings, setAllBuildings] = useState(false)
  const listSelection = allBuildings ? null : selectedBuildingId
  const [creatingFor, setCreatingFor] = useState<number | null>(null)
  // A manually added viewing belongs to one building, so "Tất cả tòa" or no pick disables the button.
  const canCreate = typeof selectedBuildingId === 'number'
  const rangeOpen = from !== '' && to !== ''
  const fromError = rangeOpen && from > to ? tr('Từ ngày phải trước hoặc bằng Đến ngày') : undefined

  return <>
    <header className="tenant-section-head">
      <SectionHeading description={tr("Khách gọi điện hoặc nhắn tin thì thêm ở đây.")}>{tr("Lịch hẹn")}</SectionHeading>
      <RoomsButton disabled={!canCreate} aria-haspopup="dialog" onClick={() => { if (canCreate) setCreatingFor(selectedBuildingId) }}>
        <StaffIcon name="add" />{tr("Thêm lịch hẹn")}
      </RoomsButton>
    </header>
    <div className="viewings-toolbar tenant-filters">
      {typeof selectedBuildingId === 'number' && <SelectField label={tr('Phạm vi lịch hẹn')} value={allBuildings ? 'all' : 'selected'} onChange={event => setAllBuildings(event.target.value === 'all')}>
        <option value="selected">{tr('Tòa đang chọn')}</option>
        <option value="all">{tr('Tất cả lịch tôi có quyền xem')}</option>
      </SelectField>}
      <TextField label={tr("Từ ngày")} type="date" value={from} error={fromError} onChange={event => setFrom(event.target.value)} />
      <TextField label={tr("Đến ngày")} type="date" value={to} onChange={event => setTo(event.target.value)} />
      <SelectField label={tr("Trạng thái")} value={status} onChange={event => setStatus(event.target.value as ViewingStatus | '')}>
        <option value="">{tr("Tất cả trạng thái")}</option>
        {(Object.keys(viewingStatusLabels) as ViewingStatus[]).map(value => <option key={value} value={value}>{tr(viewingStatusLabels[value])}</option>)}
      </SelectField>
    </div>
    {!canCreate && <p className="viewings-hint">{tr("Chọn một tòa ở thanh chọn tòa để thêm lịch hẹn.")}</p>}
    {creatingFor !== null && creatingFor === selectedBuildingId && <EditDialog title={tr("Thêm lịch hẹn mới")} closeLabel={tr("Đóng biểu mẫu")} onClose={() => setCreatingFor(null)}>
      <ViewingForm buildingId={creatingFor} onSaved={() => setCreatingFor(null)} onCancel={() => setCreatingFor(null)} />
    </EditDialog>}
    {(newOnly || rangeOpen) && !fromError && <ViewingList key={`${listSelection}:${status}:${from}:${to}`}
      selection={listSelection} status={status} from={from} to={to} />}
  </>
}
