import type { ReactNode } from 'react'
import { formatMoney } from '../../shared/formatters'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import type { Occupancy, Revenue } from './api'
import type { BuildingReport } from './report-summary'

function Metric({ label, value, children, alert = false }: { label: string; value: string; children?: ReactNode; alert?: boolean }) {
  return <div className="report-metric"><dt>{label}</dt><dd data-alert={alert || undefined}>{value}</dd>{children && <dd className="report-metric-note">{children}</dd>}</div>
}

export function ReportMetrics({ money, rooms, month }: { money?: Revenue; rooms?: Occupancy; month: string }) {
  const tr = useStaffText()
  const { lang, t } = useI18n()
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { maximumFractionDigits: 2 })
  const selected = money?.months.find(item => item.month === month)
  const previousDate = new Date(month + '-01T12:00:00Z')
  previousDate.setUTCMonth(previousDate.getUTCMonth() - 1)
  const previousMonth = previousDate.toISOString().slice(0, 7)
  const previous = money?.months.find(item => item.month === previousMonth)
  const change = selected && previous && previous.revenue > 0 ? 100 * (selected.revenue - previous.revenue) / previous.revenue : null
  return <dl className="report-metrics">
    <Metric label={tr('Doanh thu thực thu')} value={selected ? formatMoney(selected.revenue) : '—'}>
      {change !== null && t('admin.revenueChange', { change: (change > 0 ? '+' : '') + number.format(change) + '%' })}</Metric>
    <Metric label={tr('Lấp đầy hiện tại')} value={rooms ? number.format(rooms.percent) + '%' : '—'}>{rooms && <>{rooms.occupied}/{rooms.rooms} {tr('phòng đang thuê')}</>}</Metric>
    <Metric label={tr('Còn phải thu hiện tại')} value={money ? formatMoney(money.outstanding) : '—'} alert={!!money && money.outstanding > 0}>
      {money && <>{tr('Trong đó quá hạn')} · {formatMoney(money.overdue)}</>}</Metric>
    <Metric label={tr('Lợi nhuận')} value={selected ? formatMoney(selected.profit) : '—'} alert={!!selected && selected.profit < 0}>
      {selected && <>{tr('Chi phí')} · {formatMoney(selected.costs)}</>}</Metric>
  </dl>
}

function shortMonth(month: string) { return month.slice(5, 7) + '/' + month.slice(0, 4) }

export function RevenueBars({ months, selected }: { months: Revenue['months']; selected: string }) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const rows = months.slice(-6)
  const max = Math.max(1, ...rows.map(row => row.revenue))
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { maximumFractionDigits: 2 })
  return <figure className="report-panel report-bars"><figcaption>
    <h3>{tr('Doanh thu 6 tháng gần nhất')}</h3><p>{tr('Đơn vị: triệu đồng')}{rows.length > 0 && ` · ${shortMonth(rows[0].month)} – ${shortMonth(rows[rows.length - 1].month)}`}</p>
    </figcaption><div className="report-bar-legend"><span>{tr('Tháng đã chọn')}</span><span>{tr('Các tháng trước')}</span></div>
    {rows.length ? <ol>{rows.map(row => <li key={row.month} data-selected={row.month === selected || undefined}>
      <span className="rooms-visually-hidden">{shortMonth(row.month)} · {formatMoney(row.revenue)}</span>
      <div className="report-bar-track" aria-hidden="true" title={formatMoney(row.revenue)}><div className="report-bar-fill" style={{ height: 100 * row.revenue / max + '%' }}>
        <span>{row.revenue > 0 && row.revenue < 10000 ? '<' + number.format(.01) : number.format(row.revenue / 1000000)}</span>
      </div></div>
      <time aria-hidden="true" dateTime={row.month}>{shortMonth(row.month)}</time>
    </li>)}</ol> : <p>{tr('Chưa có số liệu cho kỳ này.')}</p>}
  </figure>
}

export function BuildingPerformance({ rows, month }: { rows: BuildingReport[]; month: string }) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { maximumFractionDigits: 2 })
  return <section className="report-panel report-performance"><h3>{tr('Hiệu suất theo tòa nhà')}</h3>
    <p>{tr('Lấp đầy hiện tại và thực thu tháng')} {shortMonth(month)}</p>
    {rows.length ? <ul tabIndex={rows.length > 4 ? 0 : undefined} aria-label={tr('Hiệu suất theo tòa nhà')}>{rows.map(row => <li key={row.id}>
      <div><strong>{row.name}</strong><span>{row.occupancy ? number.format(row.occupancy.percent) + '%' : '—'} · {row.period ? formatMoney(row.period.revenue) : '—'}</span></div>
      {row.occupancy && <progress aria-label={tr('Tỷ lệ lấp đầy') + ' · ' + row.name} max={100} value={row.occupancy.percent} />}
    </li>)}</ul> : <p>{tr('Chưa có tòa trong phạm vi báo cáo.')}</p>}
  </section>
}
