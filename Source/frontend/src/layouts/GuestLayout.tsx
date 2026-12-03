import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { AccountMenu, LanguageSwitch, RoomsHeader } from '../components'
import { useAuth } from '../app/auth-context'
import { useSignOut } from '../features/auth/useSignOut'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import { TenantLayout } from './TenantLayout'
import './layouts.css'

// Guest area (GUEST and TENANT, /toi): viewings and account, with a way back to the room search (30-frontend, layouts).
// Same header as TenantLayout, which this app already uses for its mobile-first area.
export function GuestLayout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  // Both roles share their own viewing URLs, including links from booking confirmations.
  if (user?.role === 'TENANT' && (pathname === '/toi' || pathname === '/toi/' || pathname.startsWith('/toi/lich-hen/'))) {
    return <TenantLayout />
  }
  return <GuestShell />
}

function GuestShell() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { signOut, signingOut } = useSignOut()
  const { lang, setLang, t } = useI18n()

  return <div className="rooms-theme layout-site layout-guest" data-rooms-ui="" data-rooms-type="app" data-functional="" onClick={event => handleInternalLinkClick(event, navigate)}>
    <RoomsHeader
      homeHref="/toi"
      currentPath={pathname}
      logoSrc="/images/rooms-logo.webp"
      links={[
        { label: t('nav.appointments'), href: '/toi' },
        { label: t('nav.findRoom'), href: '/phong' },
      ]}
      action={<div className="rooms-language-actions">
        <LanguageSwitch value={lang} toggle onChange={setLang} viLabel={t('nav.vietnamese')} enLabel={t('nav.english')} groupLabel={t('nav.language')} />
      </div>}
      account={<AccountMenu label={t('nav.account')} items={[
        { label: t('nav.myAccount'), href: '/toi/tai-khoan' },
        { label: t('nav.signOut'), disabled: signingOut, onSelect: () => void signOut() },
      ]} />}
      homeLabel={t('nav.homeLabel')}
      closeLabel={t('nav.close')}
      menuLabel={t('nav.menu')}
      mainNavLabel={t('nav.main')}
      exploreLabel={t('nav.explore')}
    />
    <main className="layout-main"><Outlet /></main>
  </div>
}
