import type { CSSProperties } from 'react'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { useQuery } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { todayHanoi } from '../pricing/labels'
import { formatMoney } from '../../shared/formatters'
import { getRevenue, getOccupancy } from './api'

function FiguresState({ error, retry }: { error: Error | null; retry(): void }) {
  const tr = useStaffText()
  return error ? <div className="dashboard-state">
    <FormError>{error.message}</FormError>
    <RoomsButton variant="sand" onClick={retry}>{tr("Tải lại số liệu")}</RoomsButton>
  </div> : <Spinner label={tr("Đang tải số liệu")} />
}

export function DashboardCharts({ scope, buildingId }: { scope: string; buildingId?: number }) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const locale = lang === 'en' ? 'en-GB' : 'vi-VN'
  const month = todayHanoi().slice(0, 7)
  const revenue = useQuery({ queryKey: ['reports', 'revenue', scope, buildingId, month], queryFn: () => getRevenue(buildingId, month) })
  const occupancy = useQuery({ queryKey: ['reports', 'occupancy', scope, buildingId], queryFn: () => getOccupancy(buildingId) })
  const o = occupancy.data
  const collected = revenue.data?.months?.find(row => row.month === month)?.revenue
  const outstanding = revenue.data?.outstanding
  // The two bars share a visual scale. The displayed amounts stay as returned by the API.
  const scale = Math.max(1, collected ?? 0, outstanding ?? 0)
  const periodLabel = new Intl.DateTimeFormat(locale, {
    month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(`${month}-01T12:00:00+07:00`))

  return <>
    <section className="dashboard-card dashboard-report" aria-labelledby="staff-occupancy">
      <div className="dashboard-card-head">
        <div>
          <h2 id="staff-occupancy">{tr("Lấp đầy hiện tại")}</h2>
          {o && <p>{o.occupied}/{o.rooms} {tr("phòng đang thuê")}</p>}
        </div>
        {o && <strong className="dashboard-rate">{new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(o.percent)}%</strong>}
      </div>
      {o ? <div className="dashboard-occupancy-chart">
        <div className="dashboard-occupancy-ring" aria-hidden="true" data-empty={o.rooms === 0 || undefined}
          style={{ '--dashboard-occupancy': `${o.percent}%` } as CSSProperties}>
          <span><strong>{o.occupied}</strong><small>/ {o.rooms}</small></span>
        </div>
        <dl className="dashboard-occupancy-legend">
          <div><dt>{tr("Đang thuê")}</dt><dd>{o.occupied}</dd></div>
          <div><dt>{tr("Chưa cho thuê")}</dt><dd>{o.rooms - o.occupied}</dd></div>
        </dl>
      </div> : <FiguresState error={occupancy.error} retry={() => void occupancy.refetch()} />}
    </section>
    <section className="dashboard-card dashboard-report" aria-labelledby="staff-balances">
      <div className="dashboard-card-head">
        <div>
          <h2 id="staff-balances">{tr("Đã thu và còn phải thu")}</h2>
          <p className="dashboard-period">{periodLabel}</p>
        </div>
        <StaffIcon name="wallet" />
      </div>
      {revenue.data ? <dl className="dashboard-balances">
        {([[tr("Đã thu trong tháng"), collected], [tr("Còn phải thu hiện tại"), outstanding]] as const).map(([label, amount]) =>
          <div key={label} className="dashboard-balance-row"
            style={{ '--dashboard-balance-size': `${100 * Math.max(0, amount ?? 0) / scale}%` } as CSSProperties}>
            <dt>{label}</dt><dd>{amount === undefined ? '—' : formatMoney(amount)}</dd>
          </div>)}
        <div className="dashboard-balance-overdue"><dt>{tr("Công nợ quá hạn")}</dt><dd>{formatMoney(revenue.data.overdue)}</dd></div>
      </dl> : <FiguresState error={revenue.error} retry={() => void revenue.refetch()} />}
    </section>
  </>
}
