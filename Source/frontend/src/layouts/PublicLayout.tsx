import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import type { RoomsNavItem } from '../components/Navigation'
import type { EntryChoice } from '../features/public/entry-choice'
import { AccountMenu, RoomsFooter, RoomsHeader } from '../components'
import { EntryScreen } from '../features/public/EntryScreen'
import { DisplayPreferences } from '../features/public/DisplayPreferences'
import { PUBLIC_VIEWING_HREF, PublicDiscoveryHeader } from '../features/public/PublicDiscoveryHeader'
import { publicBuildingAddress, usePublicBuildings } from '../features/public/usePublicBuildings'
import { saveEntryChoice } from '../features/public/entry-choice'
import { useAuth } from '../app/auth-context'
import { homeOf } from '../app/guards'
import { ContactInfo } from '../features/auth/ContactInfo'
import { useSignOut } from '../features/auth/useSignOut'
import { publicContactEmail, usePublicContact } from '../features/auth/usePublicContact'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import { playHomeButtonMotion } from '../features/public/home-button-motion'
import './layouts.css'

const quickViewingHash = '#dat-lich'

export function PublicLayout() {
  const { status, user } = useAuth()
  const navigate = useNavigate()
  const { pathname, search, hash } = useLocation()
  // UI-11 (owner 29/11/2026): / is always the entry screen; the find-room home is /timphong, so Back reaches the screen again.
  const showEntry = pathname === '/'
  const isPublicHome = pathname === '/timphong' || pathname === '/timphong/'
  const isRoomDetail = /^\/phong\/\d+\/?$/.test(pathname)
  const isServices = pathname === '/dich-vu' || pathname === '/dich-vu/'
  const isContact = pathname === '/lien-he' || pathname === '/lien-he/'
  const showcaseHeader = !showEntry
  const contact = usePublicContact()
  const { data: buildings = [] } = usePublicBuildings()
  const { t, lang } = useI18n()
  const { signOut, signingOut } = useSignOut()
  const remember = (picked: EntryChoice) => saveEntryChoice(picked)
  const portalLinks = [
    { label: t('nav.tenantEntry'), href: '/thue', onSelect: () => remember('/thue') },
    { label: t('nav.staffEntry'), href: '/ql', onSelect: () => remember('/ql') },
  ]
  // KIT-17 (owner 01/12/2026): the corner account button replaces the single "Đăng nhập" / "Đăng ký" / "Trang của tôi" link of UI-11.
  const accountItems = user
    ? [
      { label: t('nav.home'), href: homeOf(user.role) },
      { label: t('nav.account'), href: homeOf(user.role) + '/tai-khoan' },
      { label: t('nav.signOut'), disabled: signingOut, onSelect: () => void signOut() },
    ]
    : [
      { label: t('nav.login'), href: '/dang-nhap' },
      { label: t('auth.register'), href: '/dang-ky' },
      ...(showcaseHeader ? portalLinks : []),
    ]
  const entryLinks: RoomsNavItem[] = [
    { choice: 'entry', label: t('nav.findRoom'), links: [
      { label: t('nav.findRoom'), href: '/timphong', onSelect: () => remember('/') },
      ...portalLinks,
    ] },
    { label: t('nav.area'), href: '/khu-vuc' },
    { label: t('nav.contact'), href: '/lien-he' },
  ]
  const account = status !== 'loading' && <AccountMenu label={t('nav.account')} showLabel={showcaseHeader}
    items={accountItems} />

  return <div className="rooms-theme" data-rooms-ui={showEntry ? undefined : ''} data-rooms-type={showEntry ? undefined : isPublicHome ? 'home' : 'app'} data-functional={isPublicHome || pathname === '/khu-vuc' || isRoomDetail || isServices || isContact ? undefined : ''} onClick={event => handleInternalLinkClick(event, navigate)}>
    <div className={isPublicHome ? 'layout-public layout-site layout-public-home' : isRoomDetail ? 'layout-public layout-site layout-public-room' : showcaseHeader ? 'layout-public layout-site layout-public-reference' : 'layout-public layout-site'} inert={showEntry}
      onPointerOver={isPublicHome ? playHomeButtonMotion : undefined}
      onFocusCapture={isPublicHome ? playHomeButtonMotion : undefined}
      onClickCapture={isPublicHome ? playHomeButtonMotion : undefined}>
    {showEntry ? <RoomsHeader
      homeHref="/timphong" currentPath={pathname + hash} links={entryLinks}
      account={<><DisplayPreferences />{account}</>} logoSrc="/images/rooms-logo.webp"
      homeLabel={t('nav.homeLabel')} closeLabel={t('nav.close')} menuLabel={t('nav.menu')}
      mainNavLabel={t('nav.main')} exploreLabel={t('nav.explore')} />
      : <PublicDiscoveryHeader key={pathname + search + hash} account={account} />}
    <main className="layout-main"><Outlet /></main>
    <RoomsFooter id="lien-he" description={showcaseHeader && buildings.length > 0
      ? t('footer.home.description', { districts: new Intl.ListFormat(lang).format([...new Set(buildings.map(building => building.district))]) })
      : t('footer.description')} phone={contact.data?.phone} contact={[contact.data?.zaloUrl, contact.data?.facebookUrl, contact.data?.instagramUrl, contact.data?.tiktokUrl].some(url => url?.startsWith('https://')) ? <ContactInfo contact={contact.data ?? null} socialOnly /> : null}
      home={showcaseHeader ? {
        phoneLabel: t('footer.home.phone'), emailLabel: t('footer.home.email'),
        bottomLinks: [
          { label: t('footer.home.process'), href: isPublicHome ? '#quy-trinh-thue' : '/timphong#quy-trinh-thue' },
          { label: t('home.header.schedule'), href: isPublicHome ? quickViewingHash : PUBLIC_VIEWING_HREF },
        ],
      } : undefined}
      faq={{
        eyebrow: t('footer.support'), title: t('footer.faq.title'),
        action: { label: t('home.findVacant'), href: '/phong' },
        items: [
          { question: t('footer.faq.book'), answer: t('footer.faq.bookAnswer'), link: { label: t('footer.faq.chooseRoom'), href: '/phong' } },
          { question: t('footer.faq.change'), answer: t('footer.faq.changeAnswer'), link: { label: t('footer.appointments'), href: '/toi' } },
          { question: t('footer.faq.invoice'), answer: t('footer.faq.invoiceAnswer'), link: { label: t('footer.faq.openInvoices'), href: '/thue/hoa-don' } },
        ],
      }}
      findTitle={t(showcaseHeader ? 'footer.home.services' : 'footer.quickLinks')}
      links={[
        ...(showcaseHeader ? [{ label: t('footer.viewRooms'), href: '/phong' }] : []),
        ...(showcaseHeader ? [{ label: t('services.title'), href: '/dich-vu' }] : []),
        { label: t('nav.contact'), href: '/lien-he' },
        { label: t('footer.appointments'), href: '/toi' },
        { label: t('footer.tenantPortal'), href: '/thue' },
        ...(status === 'loading' ? [] : [user
          ? { label: t('nav.account'), href: homeOf(user.role) + '/tai-khoan' }
          : { label: t('footer.signIn'), href: '/dang-nhap' }]),
      ]}
      areaTitle={t(showcaseHeader ? 'footer.home.areas' : 'footer.addresses')}
      bottomLocation={buildings.map(building => ({
        label: publicBuildingAddress(building), href: '/phong?' + new URLSearchParams({ buildingId: String(building.id) }),
      }))}
      areaLinks={[{ label: t('footer.mapLink'), href: '/khu-vuc' }]}
      homeLink={{ label: t('footer.backToSearch'), href: '/timphong#tim-phong' }}
      email={publicContactEmail}
      contactStatus={contact.isPending ? <span role="status">{t('home.contact.loading')}</span>
        : contact.isError ? <span role="alert">{t('home.contact.error')} <button type="button" onClick={() => void contact.refetch()}>{t('common.retry')}</button></span> : undefined}
      contactTitle={t(showcaseHeader ? 'footer.home.support' : 'footer.support')} contactEmpty={t('footer.contactEmpty')} />
    </div>
    {showEntry && <EntryScreen videoSrc="/videos/rooms-entry.mp4" onChoose={remember} />}
  </div>
}
