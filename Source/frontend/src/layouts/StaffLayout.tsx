import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { RoomsButton, RoomsHeader } from '../components'
import type { RoomsNavItem } from '../components'
import { useAuth } from '../app/auth-context'
import { BuildingSelector } from '../features/buildings/BuildingSelector'
import { BuildingSelectionProvider } from '../features/buildings/BuildingSelectionProvider'
import { useSignOut } from '../features/auth/useSignOut'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { I18nProvider } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import './layouts.css'

export function StaffLayout() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { signOut, signingOut } = useSignOut()
  const isBoss = user?.role === 'BOSS'
  // Menu only: the Boss-only routes are also guarded in the router, so a manager who types the URL is redirected (AUTH-06).
  // Grouped by task (owner 27/11/2026, KIT-15). Bank transactions are Boss only (BANK-05).
  const links: RoomsNavItem[] = [
    { label: 'Việc hôm nay', href: '/ql' },
    { label: 'Nhà & phòng', links: [
      { label: 'Tòa nhà', href: '/ql/toa-nha' },
      { label: 'Phòng', href: '/ql/phong' },
      { label: 'Đơn giá', href: '/ql/don-gia' },
      ...(isBoss ? [{ label: 'Duyệt giá', href: '/ql/duyet-gia' }] : []),
    ] },
    { label: 'Khách thuê', links: [
      { label: 'Lịch hẹn', href: '/ql/lich-hen' },
      { label: 'Hợp đồng', href: '/ql/hop-dong' },
      { label: 'Yêu cầu', href: '/ql/yeu-cau' },
      { label: 'Tra cứu xe', href: '/ql/xe' },
      { label: 'Thông báo', href: '/ql/thong-bao' },
    ] },
    { label: 'Thu tiền', links: [
      { label: 'Chốt chỉ số', href: '/ql/chi-so' },
      { label: 'Hóa đơn', href: '/ql/hoa-don' },
      ...(isBoss ? [{ label: 'Giao dịch ngân hàng', href: '/ql/giao-dich' }] : []),
    ] },
    { label: 'Quản trị', links: [
      ...(isBoss ? [{ label: 'Nhân sự', href: '/ql/nhan-su' }] : []),
      { label: 'Báo cáo', href: '/ql/bao-cao' },
      ...(isBoss ? [
        { label: 'Nhật ký', href: '/ql/nhat-ky' },
        { label: 'Cài đặt', href: '/ql/cai-dat' },
      ] : []),
    ] },
    { label: 'Tài khoản', href: '/ql/tai-khoan' },
  ]

  return <div className="rooms-theme layout-staff" lang="vi" onClick={event => handleInternalLinkClick(event, navigate)}>
    <RoomsHeader
      homeHref="/ql"
      logoSrc="/images/rooms-logo.webp"
      links={links}
      currentPath={pathname}
      accountHref="/ql/tai-khoan"
      action={<><NotificationBell /><RoomsButton variant="outline" type="button" disabled={signingOut} onClick={() => void signOut()}>Đăng xuất</RoomsButton></>}
    />
    <main className="layout-main">
      <BuildingSelectionProvider>
        <BuildingSelector />
        <I18nProvider locale="vi"><Outlet /></I18nProvider>
      </BuildingSelectionProvider>
    </main>
  </div>
}
