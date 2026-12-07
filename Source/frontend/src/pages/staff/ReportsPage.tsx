import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { EditDialog, FormError, RoomsButton, SectionHeading, Spinner, TextField } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { buildingIdQuery } from '../../features/buildings/api'
import { getRevenue, getOccupancy, type Revenue } from '../../features/reports/api'
import { OverdueList } from '../../features/reports/OverdueList'
import { LazyReportChart as ReportChart } from '../../features/reports/LazyReportChart'
import { BuildingPerformance, ReportMetrics, RevenueBars } from '../../features/reports/ReportOverview'
import { buildingColumns, buildingReports, buildingValues, downloadReport, monthlyColumns, reportCsv } from '../../features/reports/report-summary'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { todayHanoi } from '../../features/pricing/labels'
import { formatMoney } from '../../shared/formatters'
import '../../features/contracts/contracts.css'
import '../../features/reports/reports.css'

function Balances({ data }: { data: Revenue }) {
  const tr = useStaffText()
  return <dl className="contracts-facts">{([
    [tr('Còn phải thu'), data.outstanding], [tr('Trong đó quá hạn'), data.overdue], [tr('Tiền cọc đang giữ'), data.depositsHeld],
  ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatMoney(value)}</dd></div>)}</dl>
}

export function ReportsPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const scope = authScopeKey(user)
  const buildingId = buildingIdQuery(useBuildingSelection().selectedBuildingId)
  const [month, setMonth] = useState(() => todayHanoi().slice(0, 7))
  const [buildingDetail, setBuildingDetail] = useState<number | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const revenue = useQuery({ queryKey: ['reports', 'revenue', scope, buildingId, month], queryFn: () => getRevenue(buildingId, month) })
  const occupancy = useQuery({ queryKey: ['reports', 'occupancy', scope, buildingId], queryFn: () => getOccupancy(buildingId) })
  const money = revenue.data
  const rooms = occupancy.data
  const isBoss = user?.role === 'BOSS'
  const buildings = user?.buildings ?? []
  const rows = isBoss && money ? buildingReports(money, rooms, month, buildings) : []
  const selected = rows.find(row => row.id === buildingDetail)
  function exportCsv() {
    if (!money || !rooms) return
    const building = buildings.find(item => item.id === buildingId)
    const label = buildingId ? (building?.name ?? tr('Tòa') + ' #' + buildingId) : tr(isBoss ? 'Tất cả tòa' : 'Các tòa phụ trách')
    downloadReport(reportCsv(tr, month, label, money, rooms, rows), `Rooms-bao-cao-${month}${buildingId ? '-toa-' + buildingId : ''}.csv`)
  }
  return <div className="staff-reports"><header className="report-toolbar">
    <SectionHeading description={tr('Theo dõi doanh thu, tỷ lệ lấp đầy và công nợ theo từng tòa nhà.')}>{tr('Báo cáo tổng hợp')}</SectionHeading>
    <div className="report-tools"><TextField label={tr("Tháng báo cáo")} type="month" value={month}
      onChange={e => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) setMonth(e.target.value) }} />
      <RoomsButton type="button" onClick={exportCsv} disabled={!revenue.isSuccess || !occupancy.isSuccess}><StaffIcon name="download" />{tr('Xuất báo cáo')}</RoomsButton>
    </div></header>
    {(revenue.isPending || occupancy.isPending) && <Spinner block label={tr("Đang tải báo cáo")} />}
    {(revenue.isError || occupancy.isError) && <><FormError>{revenue.error?.message ?? occupancy.error?.message}</FormError>
      <RoomsButton onClick={() => { void revenue.refetch(); void occupancy.refetch() }}>{tr("Thử lại")}</RoomsButton></>}
    {(money || rooms) && <ReportMetrics money={money} rooms={rooms} month={month} />}
    <div className="report-overview">
      {money && <RevenueBars months={money.months} selected={month} />}
      {isBoss && money && <BuildingPerformance rows={rows} month={month} />}
      {!isBoss && rooms && <section className="report-panel report-occupancy"><h3>{tr('Lấp đầy hiện tại')}</h3>
        {rooms.rooms > 0 ? <ReportChart kind="ring" title={tr("Tỷ lệ lấp đầy")} slices={[
          { label: tr('Đang thuê'), value: rooms.occupied }, { label: tr('Chưa cho thuê'), value: rooms.rooms - rooms.occupied },
        ]} /> : <p>{tr('Chưa có phòng trong phạm vi báo cáo.')}</p>}
      </section>}
    </div>
    {isBoss && rows.length > 0 && <section className="report-buildings"><h3>{tr('Chi tiết doanh thu và công nợ theo tòa')}</h3>
      <div className="report-table-scroll"><table className="report-building-table"><caption className="rooms-visually-hidden">{tr('So sánh theo tòa')}</caption>
        <thead><tr>{buildingColumns.map(label => <th scope="col" key={label}>{tr(label)}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><th scope="row"><RoomsButton variant="outline" aria-haspopup="dialog" aria-label={tr('Xem chi tiết') + ' ' + row.name}
          onClick={() => setBuildingDetail(row.id)}>{row.name}</RoomsButton></th>
          {buildingValues(row).map((value, index) => <td key={buildingColumns[index + 1]} data-label={tr(buildingColumns[index + 1])}>
            {value === undefined ? '—' : index < 2 ? value : formatMoney(value)}</td>)}</tr>)}</tbody>
      </table></div>
      {selected && <EditDialog placement="side" title={selected.name} eyebrow={tr('Báo cáo') + ' · ' + month} closeLabel={tr('Đóng chi tiết')} onClose={() => setBuildingDetail(null)}>
        <dl className="contracts-facts">{buildingValues(selected).map((value, index) => <div key={buildingColumns[index + 1]}>
          <dt>{tr(buildingColumns[index + 1])}</dt><dd>{value === undefined ? '—' : index < 2 ? value : formatMoney(value)}</dd>
        </div>)}</dl>
      </EditDialog>}
    </section>}
    {isBoss && <OverdueList key={scope + ':' + buildingId + ':' + month} scope={scope} buildingId={buildingId} month={month} />}
    {money && <section className="report-history report-panel">
      <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setHistoryOpen(true)}>{tr('Chi tiết 12 tháng và số dư hiện tại')}</RoomsButton>
      {historyOpen && <EditDialog placement="side" title={tr('Chi tiết 12 tháng và số dư hiện tại')} eyebrow={month} closeLabel={tr('Đóng chi tiết')} onClose={() => setHistoryOpen(false)}><ReportChart kind="series" title={`${tr("Doanh thu và lợi nhuận đến ")}${month}${tr(" (đồng)")}`} category="month" rows={money.months}
        series={[{ key: 'revenue', label: tr('Doanh thu'), kind: 'bar' }, { key: 'profit', label: tr('Lợi nhuận'), kind: 'line' }]} format={formatMoney} />
      <div className="report-table-scroll"><table className="report-monthly-totals"><caption>{tr("12 tháng đến")} {month}</caption>
        <thead><tr>{monthlyColumns.map(label => <th scope="col" key={label}>{tr(label)}</th>)}</tr></thead>
        <tbody>{money.months.map(r => <tr key={r.month}><th scope="row">{r.month}</th>
          <td>{formatMoney(r.revenue)}</td><td>{formatMoney(r.costs)}</td><td>{formatMoney(r.profit)}</td></tr>)}</tbody></table></div>
      <h3>{tr("Công nợ và tiền cọc hiện tại")}</h3><Balances data={money} /></EditDialog>}
    </section>}
  </div>
}
