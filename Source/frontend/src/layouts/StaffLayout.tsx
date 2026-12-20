import { listBankTransactions } from '../features/bank/api'
import { useQuery } from '@tanstack/react-query'
import { dashboardNavCounts, getDashboard } from '../features/dashboard/api'
import { useBuildingSelection } from '../features/buildings/building-selection'
import { useStaffText } from '../shared/i18n/staff'
import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { AccountMenu, LanguageSwitch, RoomsHeader } from '../components'
import type { RoomsLinkGroup, RoomsNavItem } from '../components'
import { authScopeKey, useAuth } from '../app/auth-context'
import { BuildingSelector } from '../features/buildings/BuildingSelector'
import { BuildingSelectionProvider } from '../features/buildings/BuildingSelectionProvider'
import { useSignOut } from '../features/auth/useSignOut'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { I18nProvider, useI18n } from '../shared/i18n'
import { staffChatVi } from '../shared/i18n/vi'
import { STAFF_CHAT_ROUTE, staffChatId } from '../features/public/staff-chat'
import { useStaffChat } from '../features/public/use-staff-chat'
import { useTeamWorkspace } from '../features/team/use-team-workspace'
import type { StaffChatContext } from '../features/public/use-staff-chat'
import { handleInternalLinkClick } from './internal-links'
import { StaffIcon, StaffQuickNav } from './StaffQuickNav'
import './layouts.css'

export function StaffLayout() {
  return <BuildingSelectionProvider><StaffWorkspace /></BuildingSelectionProvider>
}

function StaffWorkspace() {
  const translate = useStaffText()
  const { pathname: currentPath, search } = useLocation()
  const pathname = currentPath.replace(/\/+$/, '') || '/'
  const chatPage = pathname === STAFF_CHAT_ROUTE
  const teamPage = pathname === '/ql/nhom' || pathname === '/ql/viec'
  // Chat workspaces fill the screen under the header and scroll inside their own panes.
  const chatWorkspace = chatPage || pathname === '/ql/nhom'
  const vietnamese = chatPage || teamPage
  const tr = vietnamese ? (text: string) => text : translate
  const sectionIcons = {
    [tr('Tổng quan')]: <StaffIcon name="overview" />,
    [tr('Nhà & phòng')]: <StaffIcon name="building" />,
    [tr('Khách thuê')]: <StaffIcon name="people" />,
    [tr('Thu tiền')]: <StaffIcon name="wallet" />,
    [tr('Quản trị')]: <StaffIcon name="settings" />,
    [staffChatVi.title]: <StaffIcon name="chat" />,
    [tr('Nội bộ')]: <StaffIcon name="people" />,
    [tr('Việc')]: <StaffIcon name="clipboard" />,
  }
  const { user } = useAuth()
  const navigate = useNavigate()
  const { lang, setLang, t } = useI18n()
  const { signOut, signingOut } = useSignOut()
  const isBoss = user?.role === 'BOSS'
  const scope = authScopeKey(user)
  const enabled = Boolean(user && !user.mustChangePassword && (isBoss || user.role === 'MANAGER'))
  const { selectedBuildingId } = useBuildingSelection()
  const dashboard = useQuery({
    queryKey: ['dashboard', selectedBuildingId, scope],
    queryFn: () => getDashboard(selectedBuildingId),
    enabled,
    refetchInterval: 60_000,
  })
  const unmatched = useQuery({
    queryKey: ['bank-transactions', 'list', scope, 'UNMATCHED', 1],
    queryFn: () => listBankTransactions({ status: 'UNMATCHED', page: 1 }),
    enabled: enabled && isBoss,
    refetchInterval: 60_000,
  })
  const counts = dashboardNavCounts(enabled ? dashboard.data : undefined)
  if (enabled && isBoss) counts['/ql/giao-dich'] = unmatched.data?.meta.total ?? 0
  function taskBadge(count: number) {
    if (!count) return undefined
    const label = !vietnamese && lang === 'en' ? 'items needing attention' : 'việc cần xử lý'
    return <span className="staff-chat-nav-count" aria-label={count + ' ' + label}>{count}</span>
  }
  const { connection, unread } = useStaffChat(scope, enabled, chatPage ? staffChatId(search) : null)
  const team = useTeamWorkspace(scope, user?.id, enabled)
  const chatContext: StaffChatContext & { teamConnection: typeof team.connection } = { scope, connection, teamConnection: team.connection }
  // Menu only: the Boss-only routes are also guarded in the router, so a manager who types the URL is redirected (AUTH-06).
  // Grouped by task (owner 27/11/2026, KIT-15). Bank transactions are Boss only (BANK-05).
  const menu: RoomsNavItem[] = [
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
    { label: staffChatVi.title, href: STAFF_CHAT_ROUTE,
      ...(unread ? { badge: <span className="staff-chat-nav-count" aria-label={staffChatVi.unreadConversations(unread)}>{unread}</span> } : {}) },
    { label: tr('Nội bộ'), href: '/ql/nhom', ...(team.unread ? { badge: <span className="staff-chat-nav-count" aria-label={team.unread + ' tin chưa đọc'}>{team.unread}</span> } : {}) },
    { label: tr('Việc'), href: '/ql/viec', ...(team.open ? { badge: <span className="staff-chat-nav-count" aria-label={team.open + ' việc cần làm'}>{team.open}</span> } : {}) },
    { label: tr('Tài khoản của tôi'), href: '/ql/tai-khoan' },
  ]
  const links = menu.map((item): RoomsNavItem => {
    if ('links' in item) {
      const children = item.links.map(link => counts[link.href] ? { ...link, badge: taskBadge(counts[link.href]) } : link)
      const total = children.reduce((sum, link) => sum + (counts[link.href] ?? 0), 0)
      return total ? { ...item, links: children, badge: taskBadge(total) } : item
    }
    if (item.href !== '/ql') return item
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0) + team.open
    return total ? { ...item, badge: taskBadge(total) } : item
  })
  const pageRoot = pathname.split('/').slice(0, 3).join('/').replace(/\/$/, '')
  const section = links.find((item): item is RoomsLinkGroup => 'links' in item && item.links.some(link => link.href === pageRoot))
  const home = pageRoot === '/ql'
  const tenantIndex = section?.links[0]?.href === '/ql/lich-hen' && pageRoot === pathname
  const moneyIndex = section?.links[0]?.href === '/ql/hoa-don' && pageRoot === pathname
  const adminIndex = section?.links[0]?.href === '/ql/bao-cao' && pageRoot === pathname
  const fixedBuildingScope = (tenantIndex && pageRoot === '/ql/xe') || (moneyIndex && pageRoot === '/ql/giao-dich')
    || (adminIndex && pageRoot !== '/ql/bao-cao' && pageRoot !== '/ql/nhan-su')
  const adminDescriptions: Record<string, string> = {
    '/ql/nhat-ky': 'Theo dõi hoạt động, phân quyền và cấu hình hệ thống ROOMS.',
    '/ql/cai-dat': 'Cấu hình hệ thống, thanh toán và mẫu hợp đồng.',
  }

  const layout = <div className="rooms-theme layout-staff" data-rooms-ui={pathname.endsWith('/in') ? undefined : ''} data-rooms-type={pathname.endsWith('/in') ? undefined : 'app'} data-functional={pathname.endsWith('/in') ? undefined : ''} lang={vietnamese ? 'vi' : lang} onClick={event => handleInternalLinkClick(event, navigate)}>
    <a className="workspace-skip" href="#workspace-main">{tr("Đến nội dung chính")}</a>
    <RoomsHeader
      key={pathname}
      homeHref="/timphong"
      homeLabel={vietnamese ? 'ROOMS · Tìm phòng' : `ROOMS · ${t('nav.findRoom')}`}
      menuLabel={tr("Mở điều hướng")}
      logoSrc="/images/rooms-logo.webp"
      links={links}
      currentPath={pathname}
      accountHref="/ql/tai-khoan"
      closeLabel={vietnamese ? staffChatVi.close : t('nav.close')} mainNavLabel={vietnamese ? staffChatVi.navigation : t('nav.main')}
      workspace={{ icons: sectionIcons, search: <StaffQuickNav links={links} /> }}
      action={<>{vietnamese ? <span className="staff-chat-language">{staffChatVi.language}</span> : <LanguageSwitch value={lang} toggle onChange={setLang} viLabel={t('nav.vietnamese')} enLabel={t('nav.english')} groupLabel={t('nav.language')} />}<NotificationBell />
        <AccountMenu label={tr('Tài khoản')} name={user?.fullName} detail={isBoss ? 'Boss' : tr('Quản lý')} items={[
          { label: tr('Tài khoản của tôi'), href: '/ql/tai-khoan' },
          { label: tr('Đăng xuất'), disabled: signingOut, onSelect: () => void signOut() },
        ]} />
      </>}
    />
    <main className="layout-main" id="workspace-main" tabIndex={-1} data-home={home || undefined} data-property={section?.links[0]?.href === '/ql/toa-nha' || undefined} data-tenants={tenantIndex || undefined} data-money={moneyIndex || undefined} data-admin={adminIndex || undefined} data-chat={chatPage || undefined} data-chat-workspace={chatWorkspace || undefined}>

        {section ? <>
          <div className="workspace-intro">
            {adminIndex && adminDescriptions[pathname]
              ? <div><h1>{section.label}</h1><p>{tr(adminDescriptions[pathname])}</p></div>
              : <h1>{section.label}</h1>}
            {fixedBuildingScope
              ? <span className="workspace-scope"><StaffIcon name="building" />{isBoss ? tr('Tất cả tòa') : tr('Các tòa phụ trách')}</span>
              : <BuildingSelector />}
          </div>
          <nav className="workspace-tabs" aria-label={`${tr("Chức năng ")}${section.label}`}>
            {section.links.map(link => <a key={link.href} href={link.href} aria-current={pageRoot === link.href ? (pathname === link.href ? 'page' : 'location') : undefined}>{link.label}{link.badge}</a>)}
          </nav>
        </> : !vietnamese && <BuildingSelector />}
        <Outlet context={chatContext} />

    </main>
  </div>
  return vietnamese ? <I18nProvider locale="vi">{layout}</I18nProvider> : layout
}
