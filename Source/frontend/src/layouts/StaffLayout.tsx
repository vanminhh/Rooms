import { useStaffText } from '../shared/i18n/staff'
import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { LanguageSwitch, RoomsButton, RoomsHeader } from '../components'
import type { RoomsLinkGroup, RoomsNavItem } from '../components'
import { useAuth } from '../app/auth-context'
import { BuildingSelector } from '../features/buildings/BuildingSelector'
import { BuildingSelectionProvider } from '../features/buildings/BuildingSelectionProvider'
import { useSignOut } from '../features/auth/useSignOut'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import { StaffIcon, StaffQuickNav } from './StaffQuickNav'
import './layouts.css'

export function StaffLayout() {
  const tr = useStaffText()
  const sectionIcons = {
    [tr('Tổng quan')]: <StaffIcon name="overview" />,
    [tr('Nhà & phòng')]: <StaffIcon name="building" />,
    [tr('Khách thuê')]: <StaffIcon name="people" />,
    [tr('Thu tiền')]: <StaffIcon name="wallet" />,
    [tr('Quản trị')]: <StaffIcon name="settings" />,
  }
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { lang, setLang, t } = useI18n()
  const { signOut, signingOut } = useSignOut()
  const isBoss = user?.role === 'BOSS'
  // Menu only: the Boss-only routes are also guarded in the router, so a manager who types the URL is redirected (AUTH-06).
  // Grouped by task (owner 27/11/2026, KIT-15). Bank transactions are Boss only (BANK-05).
  const links: RoomsNavItem[] = [
    { label: tr('Tổng quan'), href: '/ql' },
    { label: tr('Nhà & phòng'), links: [
      { label: tr('Tòa nhà'), href: '/ql/toa-nha' },
      { label: tr('Phòng'), href: '/ql/phong' },
      { label: tr('Đơn giá'), href: '/ql/don-gia' },
      ...(isBoss ? [{ label: tr('Duyệt giá'), href: '/ql/duyet-gia' }] : []),
    ] },
    { label: tr('Khách thuê'), links: [
      { label: tr('Lịch hẹn'), href: '/ql/lich-hen' },
      { label: tr('Hợp đồng'), href: '/ql/hop-dong' },
      { label: tr('Yêu cầu'), href: '/ql/yeu-cau' },
      { label: tr('Tra cứu xe'), href: '/ql/xe' },
      { label: tr('Thông báo'), href: '/ql/thong-bao' },
    ] },
    { label: tr('Thu tiền'), links: [
      { label: tr('Hóa đơn'), href: '/ql/hoa-don' },
      { label: tr('Chốt chỉ số'), href: '/ql/chi-so' },
      ...(isBoss ? [{ label: tr('Giao dịch ngân hàng'), href: '/ql/giao-dich' }] : []),
    ] },
    { label: tr('Quản trị'), links: [
      { label: tr('Báo cáo'), href: '/ql/bao-cao' },
      ...(isBoss ? [
        { label: tr('Nhân sự'), href: '/ql/nhan-su' },
        { label: tr('Tài khoản'), href: '/ql/tai-khoan-nguoi-dung' }, // D-52, ACC-01
        { label: tr('Nhật ký'), href: '/ql/nhat-ky' },
        { label: tr('Cài đặt'), href: '/ql/cai-dat' },
      ] : []),
    ] },
    { label: tr('Tài khoản của tôi'), href: '/ql/tai-khoan' },
  ]
  const pageRoot = pathname.split('/').slice(0, 3).join('/').replace(/\/$/, '')
  const section = links.find((item): item is RoomsLinkGroup => 'links' in item && item.links.some(link => link.href === pageRoot))
  const home = pageRoot === '/ql'
  const initials = (user?.fullName ?? '').trim().split(/\s+/).filter(Boolean)
  const avatar = [initials[0]?.[0], initials.length > 1 ? initials.at(-1)?.[0] : ''].join('').toLocaleUpperCase('vi')

  return <div className="rooms-theme layout-staff" data-functional={pathname.endsWith('/in') ? undefined : ''} lang={lang} onClick={event => handleInternalLinkClick(event, navigate)}>
    <a className="workspace-skip" href="#workspace-main">{tr("Đến nội dung chính")}</a>
    <RoomsHeader
      key={pathname}
      homeHref="/ql"
      homeLabel={tr("ROOMS · Tổng quan")}
      menuLabel={tr("Mở điều hướng")}
      logoSrc="/images/rooms-logo.webp"
      links={links}
      currentPath={pathname}
      accountHref="/ql/tai-khoan"
      closeLabel={t('nav.close')} mainNavLabel={t('nav.main')}
      workspace={{ icons: sectionIcons, search: <StaffQuickNav links={links} /> }}
      action={<><LanguageSwitch value={lang} toggle onChange={setLang} viLabel={t('nav.vietnamese')} enLabel={t('nav.english')} groupLabel={t('nav.language')} /><NotificationBell />
        <a className="workspace-account" href="/ql/tai-khoan" aria-label={tr("Tài khoản của tôi")} aria-current={pageRoot === '/ql/tai-khoan' ? 'page' : undefined}>
          <span className="workspace-avatar" aria-hidden="true">{avatar}</span>
          <span className="workspace-person">{user?.fullName}<small>{isBoss ? 'Boss' : tr('Quản lý')}</small></span>
        </a>
        <RoomsButton variant="outline" className="workspace-logout" type="button" title={tr("Đăng xuất")} disabled={signingOut} onClick={() => void signOut()}><StaffIcon name="logout" /><span className="rooms-visually-hidden">{tr("Đăng xuất")}</span></RoomsButton>
      </>}
    />
    <main className="layout-main" id="workspace-main" tabIndex={-1} data-home={home || undefined}>
      <BuildingSelectionProvider>
        {section ? <>
          <div className="workspace-intro"><h1>{section.label}</h1><BuildingSelector /></div>
          <nav className="workspace-tabs" aria-label={`${tr("Chức năng ")}${section.label}`}>
            {section.links.map(link => <a key={link.href} href={link.href} aria-current={pageRoot === link.href ? (pathname === link.href ? 'page' : 'location') : undefined}>{link.label}</a>)}
          </nav>
        </> : <BuildingSelector />}
        <Outlet />
      </BuildingSelectionProvider>
    </main>
  </div>
}
