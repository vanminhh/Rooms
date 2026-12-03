import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { AccountMenu, LanguageSwitch, RoomsHeader } from '../components'
import { useSignOut } from '../features/auth/useSignOut'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import './layouts.css'
import './tenant.css'

export function TenantLayout() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { signOut, signingOut } = useSignOut()
  const { lang, setLang, t } = useI18n()
  const printing = /\/in\/?$/.test(pathname)

  return <div className="rooms-theme layout-site layout-tenant" data-rooms-ui={printing ? undefined : ''} data-rooms-type={printing ? undefined : 'app'} data-functional={printing ? undefined : ''} onClick={event => handleInternalLinkClick(event, navigate)}>
    <RoomsHeader
      homeHref="/thue"
      currentPath={pathname.startsWith('/toi/lich-hen/') ? '/toi' : pathname.replace(/\/$/, '')}
      logoSrc="/images/rooms-logo.webp"
      links={[
        { label: t('nav.overview'), href: '/thue' },
        { label: t('nav.contracts'), href: '/thue/hop-dong' },
        { label: t('nav.invoices'), href: '/thue/hoa-don' },
        { label: t('nav.requests'), href: '/thue/yeu-cau' },
        { label: t('nav.viewings'), href: '/toi' },
      ]}
      action={<div className="rooms-language-actions">
        <LanguageSwitch value={lang} toggle onChange={setLang} viLabel={t('nav.vietnamese')} enLabel={t('nav.english')} groupLabel={t('nav.language')} />
      </div>}
      account={<div className="tenant-header-utilities">
        {!printing && <NotificationBell inboxHref="/thue/thong-bao" />}
        <AccountMenu label={t('nav.account')} items={[
          { label: t('nav.myAccount'), href: '/thue/tai-khoan' },
          { label: t('nav.signOut'), disabled: signingOut, onSelect: () => void signOut() },
        ]} />
      </div>}
      homeLabel={t('nav.homeLabel')}
      closeLabel={t('nav.close')}
      menuLabel={t('nav.menu')}
      mainNavLabel={t('nav.main')}
      exploreLabel={t('nav.explore')}
    />
    <main className="layout-main"><Outlet /></main>
  </div>
}
