import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { RoomsButton, RoomsHeader } from '../components'
import type { RoomsLinkGroup, RoomsNavItem } from '../components'
import { useAuth } from '../app/auth-context'
import { BuildingSelector } from '../features/buildings/BuildingSelector'
import { BuildingSelectionProvider } from '../features/buildings/BuildingSelectionProvider'
import { useSignOut } from '../features/auth/useSignOut'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { I18nProvider } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import { StaffIcon, StaffQuickNav } from './StaffQuickNav'
import './layouts.css'

const sectionIcons = {
  'Tổng quan': <StaffIcon name="overview" />,
  'Nhà & phòng': <StaffIcon name="building" />,
  'Khách thuê': <StaffIcon name="people" />,
  'Thu tiền': <StaffIcon name="wallet" />,
  'Quản trị': <StaffIcon name="settings" />,
}

export function StaffLayout() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { signOut, signingOut } = useSignOut()
  const isBoss = user?.role === 'BOSS'
  // Menu only: the Boss-only routes are also guarded in the router, so a manager who types the URL is redirected (AUTH-06).
  // Grouped by task (owner 27/11/2026, KIT-15). Bank transactions are Boss only (BANK-05).
  const links: RoomsNavItem[] = [
    { label: 'Tổng quan', href: '/ql' },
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
      { label: 'Hóa đơn', href: '/ql/hoa-don' },
      { label: 'Chốt chỉ số', href: '/ql/chi-so' },
      ...(isBoss ? [{ label: 'Giao dịch ngân hàng', href: '/ql/giao-dich' }] : []),
    ] },
    { label: 'Quản trị', links: [
      { label: 'Báo cáo', href: '/ql/bao-cao' },
      ...(isBoss ? [
        { label: 'Nhân sự', href: '/ql/nhan-su' },
        { label: 'Nhật ký', href: '/ql/nhat-ky' },
        { label: 'Cài đặt', href: '/ql/cai-dat' },
      ] : []),
    ] },
    { label: 'Tài khoản', href: '/ql/tai-khoan' },
  ]
  const pageRoot = pathname.split('/').slice(0, 3).join('/').replace(/\/$/, '')
  const section = links.find((item): item is RoomsLinkGroup => 'links' in item && item.links.some(link => link.href === pageRoot))
  const home = pageRoot === '/ql'
  const initials = (user?.fullName ?? '').trim().split(/\s+/).filter(Boolean)
  const avatar = [initials[0]?.[0], initials.length > 1 ? initials.at(-1)?.[0] : ''].join('').toLocaleUpperCase('vi')

  return <div className="rooms-theme layout-staff" data-functional={pathname.endsWith('/in') ? undefined : ''} lang="vi" onClick={event => handleInternalLinkClick(event, navigate)}>
    <a className="workspace-skip" href="#workspace-main">Đến nội dung chính</a>
    <RoomsHeader
      key={pathname}
      homeHref="/ql"
      homeLabel="ROOMS · Tổng quan"
      menuLabel="Mở điều hướng"
      logoSrc="/images/rooms-logo.webp"
      links={links}
      currentPath={pathname}
      accountHref="/ql/tai-khoan"
      workspace={{ icons: sectionIcons, search: <StaffQuickNav links={links} /> }}
      action={<><NotificationBell />
        <a className="workspace-account" href="/ql/tai-khoan" aria-label="Tài khoản" aria-current={pageRoot === '/ql/tai-khoan' ? 'page' : undefined}>
          <span className="workspace-avatar" aria-hidden="true">{avatar}</span>
          <span className="workspace-person">{user?.fullName}<small>{isBoss ? 'Boss' : 'Quản lý'}</small></span>
        </a>
        <RoomsButton variant="outline" className="workspace-logout" type="button" title="Đăng xuất" disabled={signingOut} onClick={() => void signOut()}><StaffIcon name="logout" /><span className="rooms-visually-hidden">Đăng xuất</span></RoomsButton>
      </>}
    />
    <main className="layout-main" id="workspace-main" tabIndex={-1} data-home={home || undefined}>
      <BuildingSelectionProvider>
        {section ? <>
          <div className="workspace-intro"><h1>{section.label}</h1><BuildingSelector /></div>
          <nav className="workspace-tabs" aria-label={`Chức năng ${section.label}`}>
            {section.links.map(link => <a key={link.href} href={link.href} aria-current={pageRoot === link.href ? (pathname === link.href ? 'page' : 'location') : undefined}>{link.label}</a>)}
          </nav>
        </> : <BuildingSelector />}
        <I18nProvider locale="vi"><Outlet /></I18nProvider>
      </BuildingSelectionProvider>
    </main>
  </div>
}
