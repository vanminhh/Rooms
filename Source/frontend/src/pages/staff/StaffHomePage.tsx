import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { getDashboard } from '../../features/dashboard/api'
import type { DashboardView } from '../../features/dashboard/api'
import { todayHanoi, viewingTime } from '../../features/viewings/time'
import { markViewingCalled, type ViewingView } from '../../features/viewings/api'
import { useContractAction } from '../../features/contracts/actions'
import { studentPromoQuery } from '../../features/public/api'
import { apiRequest } from '../../shared/api'
import { formatDate, formatMoney } from '../../shared/formatters'
import { MoneyCards } from '../../features/dashboard/MoneyCards'
import { DashboardCharts } from '../../features/reports/DashboardCharts'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import '../../features/dashboard/dashboard.css'

const newViewingsHref = '/ql/lich-hen?status=NEW'

function StudentPromoSwitch() {
  const tr = useStaffText()
  const client = useQueryClient()
  const action = useContractAction()
  const promo = useQuery(studentPromoQuery)
  const label = tr('Quảng cáo tân sinh viên')
  if (promo.isPending) return <RoomsButton variant="outline" disabled aria-busy="true">{label} · {tr('Đang xử lý')}</RoomsButton>
  if (promo.isError) return <div>
    <FormError>{promo.error.message}</FormError>
    <RoomsButton variant="outline" onClick={() => void promo.refetch()}>{tr('Tải lại quảng cáo')}</RoomsButton>
  </div>
  const enabled = promo.data.enabled
  function toggle() {
    void action.run(async () => {
      const result = await apiRequest<{ value: { enabled: boolean } }>('/settings', {
        method: 'PATCH', body: { key: 'student_promo', value: { enabled: !enabled } },
      })
      await client.cancelQueries({ queryKey: studentPromoQuery.queryKey })
      client.setQueryData(studentPromoQuery.queryKey, result.value)
      await Promise.all(['settings', 'audit-logs'].map(key => client.invalidateQueries({ queryKey: [key] })))
    })
  }
  return <div className="dashboard-promo">
    <RoomsButton role="switch" aria-checked={enabled} aria-label={label} disabled={action.pending}
      variant="outline" magnetic={false} onClick={toggle}>
      {label}<span aria-hidden="true" />{action.pending ? tr('Đang xử lý') : enabled ? tr('Đang bật') : tr('Đang tắt')}
    </RoomsButton>
    {action.error && <FormError>{action.error}</FormError>}
  </div>
}

function DashboardShortcut({ to, icon, count, label }: {
  to: string
  icon: ComponentProps<typeof StaffIcon>['name']
  count: number
  label: string
}) {
  return <Link className="dashboard-shortcut" to={to} data-attention={count > 0 || undefined}>
    <span className="dashboard-shortcut-icon"><StaffIcon name={icon} /></span>
    <strong>{count}</strong>
    <span>{label}</span>
  </Link>
}

function ViewingRows({ items, showStatus = false }: { items: ViewingView[]; showStatus?: boolean }) {
  const tr = useStaffText()
  const { lang } = useI18n()
  return <ul className="dashboard-viewing-list">{items.map(item => <li key={item.id}>
    <div className="dashboard-viewing-copy">
      <strong>{item.guestName}</strong>
      <p>{[item.buildingName, item.roomCode, viewingTime(item, lang)].filter(Boolean).join(' · ')}</p>
    </div>
    {(item.overdue || item.overlap || showStatus) && <div className="dashboard-viewing-status">
      {item.overdue && <StatusBadge tone="overdue">{tr('Quá giờ, chưa xác nhận')}</StatusBadge>}
      {item.overlap && !showStatus && <StatusBadge tone="reserved">{tr('Trùng giờ')}</StatusBadge>}
      {showStatus && <span>{tr(item.statusLabel)}</span>}
    </div>}
  </li>)}</ul>
}

// NOTI-06 / VIEW-07: the total counts every NEW viewing; the preview fits whole rows.
function NewViewingsCard({ data }: { data: DashboardView['newViewings'] }) {
  const tr = useStaffText()
  const previewRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const preview = previewRef.current
    const list = preview?.querySelector('ul')
    if (!preview || !list || typeof ResizeObserver === 'undefined') return

    const rows = Array.from(list.children)
    const fit = () => {
      const bottom = preview.getBoundingClientRect().bottom + 0.5
      for (const row of rows) row.toggleAttribute('data-outside-preview', row.getBoundingClientRect().bottom > bottom)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(preview)
    for (const row of rows) observer.observe(row)
    return () => observer.disconnect()
  }, [data.items])

  return <section className="dashboard-card dashboard-viewings-card">
    <div className="dashboard-card-head">
      <div>
        <h3>{tr("Lịch hẹn mới")}</h3>
        {data.count > 0 && <p>{data.count} {tr("lịch hẹn mới")}</p>}
      </div>
      {data.items.some(item => item.overdue) && <StatusBadge tone="overdue">{tr("Có lịch quá giờ")}</StatusBadge>}
    </div>
    {data.count > 0
      ? <div className="dashboard-viewings-preview" ref={previewRef}><ViewingRows items={data.items} /></div>
      : <p className="dashboard-empty">{tr("Chưa có việc nào hôm nay")}</p>}
    <Link className="dashboard-card-link" to={newViewingsHref}>{tr("Xem tất cả lịch hẹn")}</Link>
  </section>
}

function PendingPricesCard({ data }: { data: NonNullable<DashboardView['pendingPrices']> }) {
  const tr = useStaffText()
  return <section className="dashboard-card">
    <div className="dashboard-card-head"><h3>{tr("Giá chờ duyệt")}</h3><StaffIcon name="tag" /></div>
    <p>{data.count} {tr("đề xuất chờ duyệt (")}{data.rooms} {tr("giá phòng,")} {data.ratePlans} {tr("đơn giá)")}</p>
    <Link className="dashboard-card-link" to="/ql/duyet-gia">{tr("Sang trang duyệt giá")}</Link>
  </section>
}

function CallTask({ viewing }: { viewing: ViewingView }) {
  const tr = useStaffText()
  const action = useContractAction()
  const client = useQueryClient()
  return <li>{viewing.guestName} · {viewing.guestPhone} · {viewing.roomCode}
    <RoomsButton type="button" variant="outline" disabled={action.pending} onClick={() => void action.run(async () => {
      await markViewingCalled(viewing.id)
      await Promise.all(['dashboard', 'viewings'].map(key => client.invalidateQueries({ queryKey: [key] })))
    })}>{action.pending ? tr('Đang ghi nhận') : tr('Đã gọi')}</RoomsButton>
    {action.error && <FormError>{action.error}</FormError>}
  </li>
}

function ContractTasks({ data }: { data: DashboardView }) {
  const tr = useStaffText()
  return <><section className="dashboard-card">
    <div className="dashboard-card-head"><h3>{tr("Cọc chưa thu")}</h3><StaffIcon name="wallet" /></div>
    {data.unpaidDeposits?.count ? <><p>{data.unpaidDeposits.count} {tr("hóa đơn tiền cọc chưa thanh toán")}</p><ul>{data.unpaidDeposits.items.map(item => <li key={item.id}>
      <Link to={`/ql/hop-dong/${item.contract.id}`}>{item.code} · {item.contract.room.code}</Link> · {item.contract.tenant.fullName} · {item.contract.tenant.phone} · {formatMoney(item.total)}{item.dueDate && <> {tr("· Hạn")} {formatDate(item.dueDate)}</>}
    </li>)}</ul></> : <p className="dashboard-empty">{tr("Không có tiền cọc chờ thu.")}</p>}
    <Link className="dashboard-card-link" to="/ql/hop-dong">{tr("Xem hợp đồng")}</Link>
  </section>
    <section className="dashboard-card">
      <div className="dashboard-card-head"><h3>{tr("Khách cần gọi sau khi phòng có người cọc")}</h3><StaffIcon name="phone" /></div>
      {data.depositCancelledViewings?.count ? <><p>{data.depositCancelledViewings.count} {tr("khách cần liên hệ")}</p><ul>{data.depositCancelledViewings.items.map(viewing => <CallTask key={viewing.id} viewing={viewing} />)}</ul></> : <p className="dashboard-empty">{tr("Không có khách đang chờ gọi.")}</p>}
      <Link className="dashboard-card-link" to="/ql/lich-hen">{tr("Xem lịch hẹn")}</Link>
    </section>
  </>
}

function pendingRequestList(data: DashboardView) {
  return data.pendingRequests?.publicInquiryCount
    ? '/ql/yeu-cau?tab=public&status=PENDING&mine=true'
    : '/ql/yeu-cau?status=PENDING'
}

function RequestCards({ data, isBoss }: { data: DashboardView; isBoss: boolean }) {
  const tr = useStaffText()
  const groups = [
    [tr('Yêu cầu chờ xử lý'), data.pendingRequests, 'status=PENDING'],
    [tr('Gia hạn đã duyệt'), data.approvedRenewals, 'status=APPROVED&type=RENEW'],
    [tr('Báo lỗi thanh toán đã chuyển Boss'), isBoss ? data.escalatedPaymentIssues : undefined, 'status=ESCALATED&type=PAYMENT_ISSUE'],
  ] as const
  const cards = groups.flatMap(([title, group, filters]) => group ? [<section key={filters} className="dashboard-card">
    <div>
      <h3>{title}</h3>
      <p>{group.count} {tr("yêu cầu")}</p>
    </div>
    {group.items.length > 0 && <ul>{group.items.map(item => <li key={item.id}>
      <Link to={`/ql/yeu-cau?${filters}&requestId=${item.id}`}>{item.title}</Link>
    </li>)}</ul>}
    {filters === 'status=PENDING' && !!data.pendingRequests?.publicInquiryCount &&
      <p>{tr('Yêu cầu của khách')} · {data.pendingRequests.publicInquiryCount}</p>}
    <Link className="dashboard-card-link" to={filters === 'status=PENDING' ? pendingRequestList(data) : `/ql/yeu-cau?${filters}`}>{tr("Xem danh sách")}</Link>
  </section>] : [])

  if (cards.length === 0) return null
  return <section className="dashboard-section" aria-labelledby="staff-request-tasks">
    <h2 id="staff-request-tasks">{tr("Yêu cầu & Phê duyệt")}</h2>
    <div className="dashboard-requests">{cards}</div>
  </section>
}

export function StaffHomePage() {
  const tr = useStaffText()
  const { lang } = useI18n()
  const { user } = useAuth()
  const { selectedBuildingId } = useBuildingSelection()
  const scope = authScopeKey(user)
  const isBoss = user?.role === 'BOSS'
  const dashboard = useQuery({
    queryKey: ['dashboard', selectedBuildingId, scope],
    queryFn: () => getDashboard(selectedBuildingId),
  })
  const data = dashboard.isSuccess ? dashboard.data : undefined
  const pendingPrices = isBoss ? data?.pendingPrices : undefined
  const today = todayHanoi()
  const locale = lang === 'en' ? 'en-GB' : 'vi-VN'
  const timeZone = 'Asia/Ho_Chi_Minh'
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone,
  }).format(new Date(`${today}T12:00:00+07:00`))

  return <>
    <header className="workspace-home-heading">
      <div>
        <time className="dashboard-date" dateTime={today}>{dateLabel}</time>
        <h1>{user ? `${tr("Xin chào, ")}${user.fullName}` : tr('Tổng quan')}</h1>
      </div>
      {isBoss && <StudentPromoSwitch />}
    </header>
    <div className="dashboard-body">
      {data && <div className="dashboard-summary">
        <DashboardCharts scope={scope} buildingId={typeof selectedBuildingId === 'number' ? selectedBuildingId : undefined} />
        <div className="dashboard-shortcuts">
          <DashboardShortcut to={newViewingsHref} icon="calendar" count={data.newViewings.count} label={tr("Lịch hẹn mới")} />
          {pendingPrices && <DashboardShortcut to="/ql/duyet-gia" icon="tag" count={pendingPrices.count} label={tr("Giá chờ duyệt")} />}
          {data.unpaidDeposits && <DashboardShortcut to="/ql/hop-dong" icon="wallet" count={data.unpaidDeposits.count} label={tr("Cọc chưa thu")} />}
          {data.pendingRequests && <DashboardShortcut to={pendingRequestList(data)} icon="clipboard" count={data.pendingRequests.count} label={tr("Yêu cầu chờ xử lý")} />}
        </div>
      </div>}
      <section className="dashboard-section" aria-labelledby="staff-today-tasks">
        <header className="dashboard-section-head">
          <h2 id="staff-today-tasks">{tr("Việc hôm nay")}</h2>
          {data && <p>{tr("Cập nhật lúc")} <time dateTime={new Date(dashboard.dataUpdatedAt).toISOString()}>
            {new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }).format(dashboard.dataUpdatedAt)}
          </time></p>}
        </header>
        {dashboard.isPending && <Spinner block label={tr("Đang xử lý")} />}
        {dashboard.isError && <div className="dashboard-state">
          <FormError>{dashboard.error.message}</FormError>
          <RoomsButton variant="sand" onClick={() => void dashboard.refetch()}>{tr("Thử lại")}</RoomsButton>
        </div>}
        {data && <>
          <div className="dashboard-tasks">
            <NewViewingsCard data={data.newViewings} />
            <div className="dashboard-task-column">
              {pendingPrices && <PendingPricesCard data={pendingPrices} />}
              <ContractTasks data={data} />
            </div>
            {data.overlappingViewings?.count > 0 && <section className="dashboard-card dashboard-overlapping-viewings">
              <div>
                <h3>{tr("Lịch hẹn trùng giờ")}</h3>
                <p>{data.overlappingViewings.count} {tr("lịch cần sắp xếp lại")}</p>
              </div>
              <ViewingRows items={data.overlappingViewings.items} showStatus />
              <Link className="dashboard-card-link" to="/ql/lich-hen">{tr("Xem lịch hẹn")}</Link>
            </section>}
          </div>
          <div className="dashboard-money-tasks"><MoneyCards data={data} /></div>
        </>}
      </section>
      {data && <RequestCards data={data} isBoss={isBoss} />}
    </div>
  </>
}
