import { currentLang } from '../../shared/i18n/core'
import { useStaffText } from '../../shared/i18n/staff'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { getDashboard } from '../../features/dashboard/api'
import type { DashboardView } from '../../features/dashboard/api'
import { viewingTime } from '../../features/viewings/time'
import { markViewingCalled, type ViewingView } from '../../features/viewings/api'
import { useContractAction } from '../../features/contracts/actions'
import { formatDate, formatMoney } from '../../shared/formatters'
import { MoneyCards } from '../../features/dashboard/MoneyCards'
import { DashboardCharts } from '../../features/reports/DashboardCharts'
import '../../features/dashboard/dashboard.css'

// NOTI-06 / VIEW-07: every NEW viewing counts (Q-P6-2); the list shows at most 5 of them.
function NewViewingsCard({ data }: { data: DashboardView['newViewings'] }) {
  const tr = useStaffText()
  return <section className="dashboard-card">
    <h3>{tr("Lịch hẹn mới")}</h3>
    {data.count === 0
      ? <p className="rooms-empty">{tr("Chưa có việc nào hôm nay")}</p>
      : <>
        <p>{data.count} {tr("lịch hẹn mới")}</p>
        <ul>{data.items.map(item => <li key={item.id}>{item.guestName} · {item.roomCode} · {viewingTime(item, currentLang())}{item.overdue ? tr(' · Quá giờ, chưa xác nhận') : ''}{item.overlap ? tr(' · Trùng giờ') : ''}</li>)}</ul>
      </>}
    <Link to="/ql/lich-hen">{tr("Xem tất cả lịch hẹn")}</Link>
  </section>
}

function PendingPricesCard({ data }: { data: NonNullable<DashboardView['pendingPrices']> }) {
  const tr = useStaffText()
  return <section className="dashboard-card">
    <h3>{tr("Giá chờ duyệt")}</h3>
    <p>{data.count} {tr("đề xuất chờ duyệt (")}{data.rooms} {tr("giá phòng,")} {data.ratePlans} {tr("đơn giá)")}</p>
    <Link to="/ql/duyet-gia">{tr("Sang trang duyệt giá")}</Link>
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
  return <><section className="dashboard-card"><h3>{tr("Cọc chưa thu")}</h3>
    {data.unpaidDeposits?.count ? <><p>{data.unpaidDeposits.count} {tr("hóa đơn tiền cọc chưa thanh toán")}</p><ul>{data.unpaidDeposits.items.map(item => <li key={item.id}>
      <Link to={`/ql/hop-dong/${item.contract.id}`}>{item.code} · {item.contract.room.code}</Link> · {item.contract.tenant.fullName} · {item.contract.tenant.phone} · {formatMoney(item.total)}{item.dueDate && <> {tr("· Hạn")} {formatDate(item.dueDate)}</>}
    </li>)}</ul></> : <p className="rooms-empty">{tr("Không có tiền cọc chờ thu.")}</p>}
    <Link to="/ql/hop-dong">{tr("Xem hợp đồng")}</Link>
  </section>
    <section className="dashboard-card"><h3>{tr("Khách cần gọi sau khi phòng có người cọc")}</h3>
      {data.depositCancelledViewings?.count ? <><p>{data.depositCancelledViewings.count} {tr("khách cần liên hệ")}</p><ul>{data.depositCancelledViewings.items.map(viewing => <CallTask key={viewing.id} viewing={viewing} />)}</ul></> : <p className="rooms-empty">{tr("Không có khách đang chờ gọi.")}</p>}
      <Link to="/ql/lich-hen">{tr("Xem lịch hẹn")}</Link>
    </section>
  </>
}

export function StaffHomePage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const { selectedBuildingId } = useBuildingSelection()
  const dashboard = useQuery({
    queryKey: ['dashboard', selectedBuildingId, authScopeKey(user)],
    queryFn: () => getDashboard(selectedBuildingId),
  })

  return <>
    <div className="workspace-home-heading">
      <h1>{user ? `${tr("Xin chào, ")}${user.fullName}` : tr('Tổng quan')}</h1>
      <p>{new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())}</p>
    </div>
    <SectionHeading>{tr("Việc hôm nay")}</SectionHeading>
    {dashboard.isPending
      ? <Spinner block label={tr("Đang xử lý")} />
      : dashboard.isError
        ? <div className="dashboard-state">
          <FormError>{dashboard.error.message}</FormError>
          <RoomsButton variant="sand" onClick={() => void dashboard.refetch()}>{tr("Thử lại")}</RoomsButton>
        </div>
        : <div className="dashboard-cards">
          <NewViewingsCard data={dashboard.data.newViewings} />
          {dashboard.data.overlappingViewings?.count > 0 && <section className="dashboard-card">
            <h3>{tr("Lịch hẹn trùng giờ")}</h3><p>{dashboard.data.overlappingViewings.count} {tr("lịch cần sắp xếp lại")}</p>
            <ul>{dashboard.data.overlappingViewings.items.map(item => <li key={item.id}>{item.guestName} · {item.roomCode} · {viewingTime(item, currentLang())} · {tr(item.statusLabel)}</li>)}</ul>
            <Link to="/ql/lich-hen">{tr("Xem tất cả lịch hẹn")}</Link>
          </section>}
          {dashboard.data.pendingPrices !== null && <PendingPricesCard data={dashboard.data.pendingPrices} />}
          <ContractTasks data={dashboard.data} />
          {([
            [tr('Yêu cầu chờ xử lý'), dashboard.data.pendingRequests, 'status=PENDING'],
            [tr('Gia hạn đã duyệt'), dashboard.data.approvedRenewals, 'status=APPROVED&type=RENEW'],
            [tr('Báo lỗi thanh toán đã chuyển Boss'), user?.role === 'BOSS' && dashboard.data.escalatedPaymentIssues, 'status=ESCALATED&type=PAYMENT_ISSUE'],
          ] as const).map(([title, group, filters]) => group && <section key={title} className="dashboard-card">
            <h3>{title}</h3><p>{group.count} {tr("yêu cầu")}</p>
            <ul>{group.items.map(item => <li key={item.id}><Link to={`/ql/yeu-cau?${filters}&requestId=${item.id}`}>{item.title}</Link></li>)}</ul>
            <Link to={`/ql/yeu-cau?${filters}`}>{tr("Xem danh sách")}</Link>
          </section>)}
          <MoneyCards data={dashboard.data} />
          <DashboardCharts scope={authScopeKey(user)} buildingId={typeof selectedBuildingId === 'number' ? selectedBuildingId : undefined} />
        </div>}
  </>
}
