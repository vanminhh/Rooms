import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { AccountMenu, LanguageSwitch, RoomsHeader } from '../components'
import { useAuth } from '../app/auth-context'
import { useSignOut } from '../features/auth/useSignOut'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import { TenantLayout } from './TenantLayout'
import './layouts.css'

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
      wide
      homeHref="/timphong"
      currentPath={pathname.startsWith('/toi/lich-hen/') ? '/toi' : pathname.replace(/\/$/, '')}
      logoSrc="/images/rooms-logo.webp"
      links={[
        { label: t('nav.appointments'), href: '/toi' },
        { label: t('nav.findRoom'), href: '/phong' },
      ]}
      action={<div className="rooms-language-actions">
        <LanguageSwitch value={lang} toggle onChange={setLang} viLabel={t('nav.vietnamese')} enLabel={t('nav.english')} groupLabel={t('nav.language')} />
      </div>}
      account={<AccountMenu label={t('nav.account')} showLabel items={[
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
    <footer className="guest-footer">
      <div><strong>ROOMS</strong><small>© {new Date().getFullYear()} ROOMS Apartments Hanoi</small></div>
      <nav aria-label={t('footer.quickLinks')}>
        <a href="/phong">{t('nav.findRoom')}</a>
        <a href="/khu-vuc">{t('nav.area')}</a>
        <a href="/dich-vu">{t('services.title')}</a>
        <a href="/lien-he">{t('nav.contact')}</a>
      </nav>
    </footer>
  </div>
}
