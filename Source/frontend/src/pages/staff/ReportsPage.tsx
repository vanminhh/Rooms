import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { FormError, RoomsButton, SectionHeading, Spinner, TextField } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { buildingIdQuery } from '../../features/buildings/api'
import { getRevenue, getOccupancy, type Revenue } from '../../features/reports/api'
import { OverdueList } from '../../features/reports/OverdueList'
import { LazyReportChart as ReportChart } from '../../features/reports/LazyReportChart'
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
  const revenue = useQuery({ queryKey: ['reports', 'revenue', scope, buildingId, month], queryFn: () => getRevenue(buildingId, month) })
  const occupancy = useQuery({ queryKey: ['reports', 'occupancy', scope, buildingId], queryFn: () => getOccupancy(buildingId) })
  const selected = revenue.data?.months.find(item => item.month === month)
  return <div className="staff-reports"><header className="report-toolbar"><SectionHeading>{tr("Báo cáo")}</SectionHeading>
    <TextField label={tr("Tháng báo cáo")} type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value) }} />
    </header>
    {(revenue.isPending || occupancy.isPending) && <Spinner block label={tr("Đang tải báo cáo")} />}
    {(revenue.isError || occupancy.isError) && <><FormError>{revenue.error?.message ?? occupancy.error?.message}</FormError>
      <RoomsButton onClick={() => { void revenue.refetch(); void occupancy.refetch() }}>{tr("Thử lại")}</RoomsButton></>}
    <div className="report-overview">
    {occupancy.data && <section className="report-panel report-occupancy"><h2>{tr("Tỷ lệ lấp đầy")}</h2><p>{tr("Lấp đầy hiện tại:")} {occupancy.data.occupied}/{occupancy.data.rooms} {tr("phòng (")}{occupancy.data.percent}%)</p>
    {!!occupancy.data?.rooms && <ReportChart kind="ring" title={tr("Tỷ lệ lấp đầy")} slices={[
      { label: tr('Đang thuê'), value: occupancy.data.occupied },
      { label: tr('Chưa cho thuê'), value: occupancy.data.rooms - occupancy.data.occupied },
    ]} />}</section>}
    {revenue.data && <section className="report-panel"><h2>{tr("Doanh thu và lợi nhuận")}</h2>
      {selected && <p>{tr("Đã thu tháng")} {month}: {formatMoney(selected.revenue)}</p>}
      <ReportChart kind="series" title={`${tr("Doanh thu và lợi nhuận đến ")}${month}${tr(" (đồng)")}`} category="month" rows={revenue.data.months}
        series={[{ key: 'revenue', label: tr('Doanh thu'), kind: 'bar' }, { key: 'profit', label: tr('Lợi nhuận'), kind: 'line' }]} format={formatMoney} />
    </section>}</div>
    {revenue.data && <><div className="report-panel report-table-scroll"><table className="report-monthly-totals"><caption>{tr("12 tháng đến")} {month}</caption>
        <thead><tr>{[tr('Tháng'), tr('Doanh thu'), tr('Chi phí'), tr('Lợi nhuận')].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{revenue.data.months.map(r => <tr key={r.month}><th scope="row">{r.month}</th>
          <td>{formatMoney(r.revenue)}</td><td>{formatMoney(r.costs)}</td><td>{formatMoney(r.profit)}</td></tr>)}</tbody></table></div>
      <section className="report-panel"><h2>{tr("Công nợ và tiền cọc hiện tại")}</h2><Balances data={revenue.data} /></section>
      {user?.role === 'BOSS' && <section className="report-panel"><h2>{tr("So sánh theo tòa")}</h2>{revenue.data.comparison?.map(b => {
        const m = b.months.find(item => item.month === month)
        const o = occupancy.data?.comparison?.find(item => item.buildingId === b.buildingId)
        return <article key={b.buildingId}><h3>{b.name}</h3>{m && <p>{tr("Doanh thu")} {formatMoney(m.revenue)} {tr("· Lợi nhuận")} {formatMoney(m.profit)}</p>}
          {o && <p>{tr("Lấp đầy:")} {o.occupied}/{o.rooms} {tr("phòng (")}{o.percent}%)</p>}<Balances data={b} /></article>
      })}</section>}
    </>}
    {user?.role === 'BOSS' && <OverdueList key={scope + ':' + buildingId + ':' + month} scope={scope} buildingId={buildingId} month={month} />}
  </div>
}
